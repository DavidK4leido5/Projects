package email

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"html"
	"io"
	"net/http"
	"net/mail"
	"strings"
	"time"
)

const (
	ProviderAuto   = "auto"
	ProviderLog    = "log"
	ProviderResend = "resend"
	ProviderBrevo  = "brevo"
)

const (
	defaultBrevoEndpoint  = "https://api.brevo.com/v3/smtp/email"
	defaultResendEndpoint = "https://api.resend.com/emails"
)

// Config selects the outbound email provider. Provider "auto" prefers Brevo
// when a Brevo API key is set, then Resend, and falls back to logging.
type Config struct {
	Provider     string
	From         string
	ReplyTo      string
	ResendAPIKey string
	BrevoAPIKey  string
}

type Sender struct {
	provider string
	from     string
	fromName string
	fromAddr string
	replyTo  string

	resendAPIKey string
	brevoAPIKey  string
	client       *http.Client

	brevoEndpoint  string
	resendEndpoint string
}

type Message struct {
	To      string
	Subject string
	Task    string
	Body    string
	// HTML overrides the default plain-text renderer when a sender supplies a
	// complete, already-escaped email body (for example the daily digest).
	HTML    string
	EventID string
	// IdempotencyKey overrides EventID for the provider idempotency header.
	// Batched notification email uses the stable batchId:toEmail key.
	IdempotencyKey string
}

// PermanentError means retrying the same message cannot succeed. The worker
// marks the email failed and acknowledges the queue message instead of
// retrying until the retry budget is exhausted.
type PermanentError struct {
	Message string
}

func (e *PermanentError) Error() string { return e.Message }

// IsPermanent reports whether err should stop retrying.
func IsPermanent(err error) bool {
	var target *PermanentError
	return errors.As(err, &target)
}

func NewSender(cfg Config) (*Sender, error) {
	provider := strings.ToLower(strings.TrimSpace(cfg.Provider))
	switch provider {
	case "", ProviderAuto:
		switch {
		case strings.TrimSpace(cfg.BrevoAPIKey) != "":
			provider = ProviderBrevo
		case strings.TrimSpace(cfg.ResendAPIKey) != "":
			provider = ProviderResend
		default:
			provider = ProviderLog
		}
	}
	switch provider {
	case ProviderLog, ProviderResend, ProviderBrevo:
	default:
		return nil, fmt.Errorf("unsupported EMAIL_PROVIDER %q (want auto, log, resend or brevo)", cfg.Provider)
	}

	sender := &Sender{
		provider:       provider,
		from:           strings.TrimSpace(cfg.From),
		resendAPIKey:   strings.TrimSpace(cfg.ResendAPIKey),
		brevoAPIKey:    strings.TrimSpace(cfg.BrevoAPIKey),
		client:         &http.Client{Timeout: 20 * time.Second},
		brevoEndpoint:  defaultBrevoEndpoint,
		resendEndpoint: defaultResendEndpoint,
	}

	if address, err := mail.ParseAddress(sender.from); err == nil {
		sender.fromName = strings.TrimSpace(address.Name)
		sender.fromAddr = address.Address
	} else if provider != ProviderLog {
		return nil, fmt.Errorf("EMAIL_FROM must be a valid address: %w", err)
	}
	if sender.fromName == "" {
		sender.fromName = "Taskflow"
	}

	if replyTo := strings.TrimSpace(cfg.ReplyTo); replyTo != "" {
		address, err := mail.ParseAddress(replyTo)
		if err != nil && provider != ProviderLog {
			return nil, fmt.Errorf("EMAIL_REPLY_TO must be a valid address: %w", err)
		}
		if err == nil {
			sender.replyTo = address.Address
		}
	}

	switch provider {
	case ProviderBrevo:
		if sender.brevoAPIKey == "" {
			return nil, errors.New("EMAIL_PROVIDER=brevo requires BREVO_API_KEY")
		}
		if sender.fromAddr == "" {
			return nil, errors.New("EMAIL_PROVIDER=brevo requires a valid EMAIL_FROM address")
		}
	case ProviderResend:
		if sender.resendAPIKey == "" {
			return nil, errors.New("EMAIL_PROVIDER=resend requires RESEND_API_KEY")
		}
		if sender.fromAddr == "" {
			return nil, errors.New("EMAIL_PROVIDER=resend requires a valid EMAIL_FROM address")
		}
	}
	return sender, nil
}

// Provider exposes the selected transport for startup logging.
func (s *Sender) Provider() string { return s.provider }

func (s *Sender) Send(ctx context.Context, message Message) (string, error) {
	switch s.provider {
	case ProviderLog:
		return "log", nil
	case ProviderBrevo:
		return s.sendBrevo(ctx, message)
	case ProviderResend:
		return s.sendResend(ctx, message)
	default:
		return "", fmt.Errorf("unsupported email provider %q", s.provider)
	}
}

func (s *Sender) sendBrevo(ctx context.Context, message Message) (string, error) {
	to, err := recipientAddress(message.To)
	if err != nil {
		return "", err
	}
	payload := map[string]any{
		"sender": map[string]string{
			"name":  s.fromName,
			"email": s.fromAddr,
		},
		"to":          []map[string]string{{"email": to}},
		"subject":     sanitizeHeader(message.Subject),
		"htmlContent": renderHTML(message),
		"textContent": message.Body,
	}
	if s.replyTo != "" {
		payload["replyTo"] = map[string]string{"email": s.replyTo}
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.brevoEndpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("api-key", s.brevoAPIKey)
	req.Header.Set("accept", "application/json")
	req.Header.Set("Content-Type", "application/json")

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<10))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", providerError("brevo", resp.StatusCode, responseBody)
	}

	var result struct {
		MessageID string `json:"messageId"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil || strings.TrimSpace(result.MessageID) == "" {
		return "brevo", nil
	}
	return result.MessageID, nil
}

func (s *Sender) sendResend(ctx context.Context, message Message) (string, error) {
	to, err := recipientAddress(message.To)
	if err != nil {
		return "", err
	}
	payload := map[string]any{
		"from":    s.from,
		"to":      []string{to},
		"subject": sanitizeHeader(message.Subject),
		"html":    renderHTML(message),
		"text":    message.Body,
	}
	if s.replyTo != "" {
		payload["reply_to"] = s.replyTo
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, s.resendEndpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+s.resendAPIKey)
	req.Header.Set("Content-Type", "application/json")
	idempotencyKey := strings.TrimSpace(message.IdempotencyKey)
	if idempotencyKey == "" {
		idempotencyKey = message.EventID
	}
	if idempotencyKey != "" {
		req.Header.Set("Idempotency-Key", idempotencyKey)
	}

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<10))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", providerError("resend", resp.StatusCode, responseBody)
	}

	var result struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return "", nil
	}
	return result.ID, nil
}

func recipientAddress(value string) (string, error) {
	address, err := mail.ParseAddress(strings.TrimSpace(value))
	if err != nil {
		return "", &PermanentError{Message: "invalid recipient email: " + err.Error()}
	}
	return address.Address, nil
}

func sanitizeHeader(value string) string {
	replacer := strings.NewReplacer("\r", " ", "\n", " ")
	return strings.TrimSpace(replacer.Replace(value))
}

func providerError(provider string, status int, body []byte) error {
	message := fmt.Sprintf("%s returned %d: %s", provider, status, strings.TrimSpace(string(body)))
	if isPermanentStatus(status) {
		return &PermanentError{Message: message}
	}
	return errors.New(message)
}

func isPermanentStatus(status int) bool {
	switch status {
	case http.StatusBadRequest, http.StatusUnauthorized, http.StatusPaymentRequired,
		http.StatusForbidden, http.StatusNotFound, http.StatusMethodNotAllowed,
		http.StatusNotAcceptable, http.StatusConflict, http.StatusGone,
		http.StatusRequestEntityTooLarge, http.StatusUnsupportedMediaType,
		http.StatusUnprocessableEntity:
		return true
	default:
		return false
	}
}

func renderHTML(message Message) string {
	if strings.TrimSpace(message.HTML) != "" {
		return message.HTML
	}
	body := strings.ReplaceAll(html.EscapeString(message.Body), "\n", "<br>\n")
	// Board invitations have no task, so omit the task footer rather than
	// render an empty label.
	footer := ""
	if task := strings.TrimSpace(message.Task); task != "" {
		footer = `
    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e5e9e4;font-size:13px;color:#64706c">Task: ` + html.EscapeString(task) + `</p>`
	}
	return `<!doctype html>
<html><body style="margin:0;background:#f4f1ea;font-family:Arial,sans-serif;color:#17211f">
  <div style="max-width:560px;margin:32px auto;background:#fff;border:1px solid #d8ded8;border-radius:16px;padding:32px">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#0f766e">Taskflow</p>
    <h1 style="margin:0 0 16px;font-size:24px">` + html.EscapeString(message.Subject) + `</h1>
    <p style="margin:0 0 12px;font-size:16px;line-height:1.6">` + body + `</p>` + footer + `
  </div>
</body></html>`
}
