package email

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"html"
	"io"
	"net/http"
	"strings"
	"time"
)

type Sender struct {
	apiKey string
	from   string
	client *http.Client
}

type Message struct {
	To      string
	Subject string
	Task    string
	Body    string
	EventID string
}

func NewSender(apiKey, from string) *Sender {
	return &Sender{
		apiKey: apiKey,
		from:   from,
		client: &http.Client{Timeout: 20 * time.Second},
	}
}

func (s *Sender) Send(ctx context.Context, message Message) (string, error) {
	if strings.TrimSpace(s.apiKey) == "" {
		return "log", nil
	}

	payload := map[string]any{
		"from":    s.from,
		"to":      []string{message.To},
		"subject": message.Subject,
		"html":    renderHTML(message),
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, "https://api.resend.com/emails", bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Authorization", "Bearer "+s.apiKey)
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Idempotency-Key", message.EventID)

	resp, err := s.client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	responseBody, _ := io.ReadAll(io.LimitReader(resp.Body, 8<<10))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return "", fmt.Errorf("resend returned %d: %s", resp.StatusCode, strings.TrimSpace(string(responseBody)))
	}

	var result struct {
		ID string `json:"id"`
	}
	if err := json.Unmarshal(responseBody, &result); err != nil {
		return "", nil
	}
	return result.ID, nil
}

func renderHTML(message Message) string {
	return `<!doctype html>
<html><body style="margin:0;background:#f4f1ea;font-family:Arial,sans-serif;color:#17211f">
  <div style="max-width:560px;margin:32px auto;background:#fff;border:1px solid #d8ded8;border-radius:16px;padding:32px">
    <p style="margin:0 0 8px;font-size:12px;letter-spacing:.14em;text-transform:uppercase;color:#0f766e">Taskflow</p>
    <h1 style="margin:0 0 16px;font-size:24px">` + html.EscapeString(message.Subject) + `</h1>
    <p style="margin:0 0 12px;font-size:16px;line-height:1.6">` + html.EscapeString(message.Body) + `</p>
    <p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #e5e9e4;font-size:13px;color:#64706c">Task: ` + html.EscapeString(message.Task) + `</p>
  </div>
</body></html>`
}
