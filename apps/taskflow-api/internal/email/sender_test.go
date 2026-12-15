package email

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestRenderHTMLEscapesUserContent(t *testing.T) {
	rendered := renderHTML(Message{
		Subject: "<b>subject</b>",
		Body:    "line one <img src=x onerror=alert(1)>\nline two",
		Task:    "<task>",
	})
	for _, raw := range []string{"<img src=x", "<b>subject</b>", "<task>"} {
		if strings.Contains(rendered, raw) {
			t.Fatalf("renderHTML did not escape %q:\n%s", raw, rendered)
		}
	}
	for _, escaped := range []string{"&lt;img src=x onerror=alert(1)&gt;", "&lt;b&gt;subject&lt;/b&gt;", "&lt;task&gt;", "line one", "line two"} {
		if !strings.Contains(rendered, escaped) {
			t.Fatalf("renderHTML missing %q:\n%s", escaped, rendered)
		}
	}
	if !strings.Contains(rendered, "<br>") {
		t.Fatal("newlines should render as <br>")
	}
}

func TestRenderHTMLUsesProvidedTemplate(t *testing.T) {
	template := "<!doctype html><html><body><p>Custom digest</p></body></html>"
	if got := renderHTML(Message{Subject: "Ignored", Body: "plain", HTML: template}); got != template {
		t.Fatalf("renderHTML should return the supplied HTML, got %q", got)
	}
}

func TestProviderSelection(t *testing.T) {
	validFrom := "Taskflow <sender@gmail.com>"
	cases := []struct {
		name    string
		cfg     Config
		want    string
		wantErr bool
	}{
		{"auto falls back to log", Config{From: validFrom}, ProviderLog, false},
		{"auto prefers brevo", Config{From: validFrom, BrevoAPIKey: "brevo-key", ResendAPIKey: "resend-key"}, ProviderBrevo, false},
		{"auto uses resend", Config{From: validFrom, ResendAPIKey: "resend-key"}, ProviderResend, false},
		{"explicit log wins", Config{Provider: "log", From: validFrom, BrevoAPIKey: "brevo-key"}, ProviderLog, false},
		{"brevo requires key", Config{Provider: "brevo", From: validFrom}, "", true},
		{"resend requires key", Config{Provider: "resend", From: validFrom}, "", true},
		{"unknown provider rejected", Config{Provider: "mailgun", From: validFrom}, "", true},
		{"invalid from rejected", Config{Provider: "brevo", From: "not-an-email", BrevoAPIKey: "brevo-key"}, "", true},
	}
	for _, test := range cases {
		t.Run(test.name, func(t *testing.T) {
			sender, err := NewSender(test.cfg)
			if test.wantErr {
				if err == nil {
					t.Fatalf("expected error, got provider %q", sender.Provider())
				}
				return
			}
			if err != nil {
				t.Fatalf("NewSender: %v", err)
			}
			if sender.Provider() != test.want {
				t.Fatalf("provider = %q, want %q", sender.Provider(), test.want)
			}
		})
	}
}

func TestLogProviderDoesNotCallNetwork(t *testing.T) {
	sender, err := NewSender(Config{Provider: "log", From: "Taskflow <sender@gmail.com>"})
	if err != nil {
		t.Fatal(err)
	}
	providerID, err := sender.Send(context.Background(), Message{To: "user@example.com", Subject: "Hi"})
	if err != nil || providerID != "log" {
		t.Fatalf("log provider = %q, %v", providerID, err)
	}
}

func TestBrevoSend(t *testing.T) {
	var captured map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			t.Errorf("method = %s", r.Method)
		}
		if r.URL.Path != "/v3/smtp/email" {
			t.Errorf("path = %s", r.URL.Path)
		}
		if r.Header.Get("api-key") != "brevo-key" {
			t.Errorf("api-key header = %q", r.Header.Get("api-key"))
		}
		if r.Header.Get("accept") != "application/json" {
			t.Errorf("accept header = %q", r.Header.Get("accept"))
		}
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			t.Fatalf("decode body: %v", err)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"messageId":"<brevo-message@gmail.com>"}`))
	}))
	defer server.Close()

	sender, err := NewSender(Config{
		Provider:    "brevo",
		From:        "Taskflow <sender@gmail.com>",
		ReplyTo:     "replies@gmail.com",
		BrevoAPIKey: "brevo-key",
	})
	if err != nil {
		t.Fatal(err)
	}
	sender.client = server.Client()
	sender.brevoEndpoint = server.URL + "/v3/smtp/email"

	providerID, err := sender.Send(context.Background(), Message{
		To:      "alex@example.com",
		Subject: "2 updates on Ship it\r\nBcc: bad@example.com",
		Task:    "Ship it",
		Body:    "moved this task from To Do to Done",
	})
	if err != nil {
		t.Fatalf("Send: %v", err)
	}
	if providerID != "<brevo-message@gmail.com>" {
		t.Fatalf("provider id = %q", providerID)
	}
	senderPayload, _ := captured["sender"].(map[string]any)
	if senderPayload["name"] != "Taskflow" || senderPayload["email"] != "sender@gmail.com" {
		t.Fatalf("sender payload = %#v", senderPayload)
	}
	to, _ := captured["to"].([]any)
	if len(to) != 1 {
		t.Fatalf("to payload = %#v", captured["to"])
	}
	toItem, _ := to[0].(map[string]any)
	if toItem["email"] != "alex@example.com" {
		t.Fatalf("to = %#v", toItem)
	}
	if subject, _ := captured["subject"].(string); strings.ContainsAny(subject, "\r\n") {
		t.Fatalf("subject was not sanitized: %q", subject)
	}
	htmlContent, _ := captured["htmlContent"].(string)
	if !strings.Contains(htmlContent, "moved this task") {
		t.Fatalf("htmlContent missing body: %q", htmlContent)
	}
	textContent, _ := captured["textContent"].(string)
	if textContent != "moved this task from To Do to Done" {
		t.Fatalf("textContent = %q", textContent)
	}
	replyTo, _ := captured["replyTo"].(map[string]any)
	if replyTo["email"] != "replies@gmail.com" {
		t.Fatalf("replyTo = %#v", captured["replyTo"])
	}
}

func TestBrevoErrorClassification(t *testing.T) {
	cases := []struct {
		status        int
		wantPermanent bool
	}{
		{400, true},
		{401, true},
		{403, true},
		{422, true},
		{408, false},
		{429, false},
		{500, false},
		{503, false},
	}
	for _, test := range cases {
		t.Run(http.StatusText(test.status), func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				http.Error(w, "provider says no", test.status)
			}))
			defer server.Close()
			sender, err := NewSender(Config{Provider: "brevo", From: "Taskflow <sender@gmail.com>", BrevoAPIKey: "brevo-key"})
			if err != nil {
				t.Fatal(err)
			}
			sender.client = server.Client()
			sender.brevoEndpoint = server.URL
			_, sendErr := sender.Send(context.Background(), Message{To: "alex@example.com", Subject: "Hi"})
			if sendErr == nil {
				t.Fatal("expected error")
			}
			if IsPermanent(sendErr) != test.wantPermanent {
				t.Fatalf("IsPermanent(%v) = %v, want %v", sendErr, IsPermanent(sendErr), test.wantPermanent)
			}
		})
	}
}

func TestInvalidRecipientIsPermanentBeforeRequest(t *testing.T) {
	sender, err := NewSender(Config{Provider: "brevo", From: "Taskflow <sender@gmail.com>", BrevoAPIKey: "brevo-key"})
	if err != nil {
		t.Fatal(err)
	}
	sender.brevoEndpoint = "http://127.0.0.1:1/v3/smtp/email"
	_, sendErr := sender.Send(context.Background(), Message{To: "not-an-email", Subject: "Hi"})
	if sendErr == nil || !IsPermanent(sendErr) {
		t.Fatalf("expected permanent recipient error, got %v", sendErr)
	}
}

func TestResendStillWorks(t *testing.T) {
	var captured map[string]any
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer resend-key" {
			t.Errorf("authorization = %q", r.Header.Get("Authorization"))
		}
		if r.Header.Get("Idempotency-Key") != "batch-1:alex@example.com" {
			t.Errorf("idempotency = %q", r.Header.Get("Idempotency-Key"))
		}
		if err := json.NewDecoder(r.Body).Decode(&captured); err != nil {
			t.Fatal(err)
		}
		_, _ = w.Write([]byte("{\"id\":\"resend-message-id\"}"))
	}))
	defer server.Close()

	sender, err := NewSender(Config{Provider: "resend", From: "Taskflow <sender@gmail.com>", ResendAPIKey: "resend-key"})
	if err != nil {
		t.Fatal(err)
	}
	sender.client = server.Client()
	sender.resendEndpoint = server.URL
	providerID, err := sender.Send(context.Background(), Message{
		To:             "alex@example.com",
		Subject:        "Hi",
		Task:           "Ship it",
		Body:           "body text",
		IdempotencyKey: "batch-1:alex@example.com",
	})
	if err != nil {
		t.Fatal(err)
	}
	if providerID != "resend-message-id" {
		t.Fatalf("provider id = %q", providerID)
	}
	if captured["from"] != "Taskflow <sender@gmail.com>" {
		t.Fatalf("from = %#v", captured["from"])
	}
	if captured["text"] != "body text" {
		t.Fatalf("text = %#v", captured["text"])
	}
}
