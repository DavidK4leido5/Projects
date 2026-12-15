package worker

import (
	"strings"
	"testing"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

func TestDigestRunDate(t *testing.T) {
	manila := time.FixedZone("Asia/Manila", 8*60*60)
	cases := []struct {
		name     string
		now      time.Time
		hour     int
		wantDate string
		wantDue  bool
	}{
		{"at configured hour", time.Date(2026, 12, 15, 8, 0, 0, 0, manila), 8, "2026-12-15", true},
		{"within configured hour", time.Date(2026, 12, 15, 8, 59, 59, 0, manila), 8, "2026-12-15", true},
		{"one minute before", time.Date(2026, 12, 15, 7, 59, 59, 0, manila), 8, "", false},
		{"catch-up window one hour after", time.Date(2026, 12, 15, 9, 0, 0, 0, manila), 8, "2026-12-15", true},
		{"catch-up window last minute", time.Date(2026, 12, 15, 10, 59, 59, 0, manila), 8, "2026-12-15", true},
		{"after catch-up window", time.Date(2026, 12, 15, 11, 0, 0, 0, manila), 8, "", false},
		{"utc instant uses local date", time.Date(2026, 12, 14, 23, 30, 0, 0, time.UTC), 7, "2026-12-15", true},
		{"midnight hour", time.Date(2026, 12, 15, 0, 0, 0, 0, manila), 0, "2026-12-15", true},
		{"utc fallback when location nil", time.Date(2026, 12, 15, 8, 0, 0, 0, time.UTC), 8, "2026-12-15", true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			loc := manila
			if tc.name == "utc fallback when location nil" {
				loc = nil
			}
			date, due := digestRunDate(tc.now, loc, tc.hour)
			if due != tc.wantDue || date != tc.wantDate {
				t.Fatalf("digestRunDate() = (%q, %v), want (%q, %v)", date, due, tc.wantDate, tc.wantDue)
			}
		})
	}
}

func TestDailyDigestEmailMessage(t *testing.T) {
	digest, ok := notification.BuildDigest(notification.DigestInput{
		UserName: "Maya",
		Today:    "2026-12-15",
		AppURL:   "https://taskflow.example/",
		Reminders: []notification.Reminder{
			{TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh", DueDate: "2026-12-15"},
		},
		Updates: []notification.Update{
			{TaskID: "t2", TaskTitle: "Review copy", BoardName: "Website Refresh", LatestAt: time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC), Lines: []string{"moved this task from To Do to In Progress"}},
		},
	})
	if !ok {
		t.Fatal("digest must build")
	}
	message := dailyDigestEmailMessage("maya@example.com", "user-1", "2026-12-15", digest)
	if message.To != "maya@example.com" {
		t.Fatalf("to = %q", message.To)
	}
	if message.Subject != "Taskflow daily summary: 1 due, 1 update" || message.Subject != digest.Subject {
		t.Fatalf("subject = %q", message.Subject)
	}
	if message.Body != digest.EmailBody {
		t.Fatal("body must be the digest email body")
	}
	if message.HTML == "" || !strings.Contains(message.HTML, "<html") || !strings.Contains(message.HTML, "Open Taskflow") {
		t.Fatal("digest email must carry the branded HTML template")
	}
	if message.Task != "" {
		t.Fatalf("digest email must not carry a single-task footer, got %q", message.Task)
	}
	if message.IdempotencyKey != "daily-digest:user-1:2026-12-15" {
		t.Fatalf("idempotency key = %q", message.IdempotencyKey)
	}
	if got := dailyDigestIdempotencyKey("user-1", "2026-12-15"); got != "daily-digest:user-1:2026-12-15" {
		t.Fatalf("idempotency key helper = %q", got)
	}
	for _, want := range []string{
		"Hi Maya,",
		"Your daily summary for Tuesday, December 15, 2026.",
		"DUE SOON & OVERDUE",
		"UPDATES TO YOUR TASKS",
		"Open Taskflow: https://taskflow.example/my-tasks",
	} {
		if !strings.Contains(message.Body, want) {
			t.Fatalf("email body missing %q:\n%s", want, message.Body)
		}
	}
}

func TestDigestConfigDefaultsAndValidation(t *testing.T) {
	t.Setenv("DATABASE_URL", "postgres://user:pass@localhost:5432/taskflow")
	t.Setenv("SUPABASE_URL", "")
	t.Setenv("SUPABASE_JWKS_URL", "")
	t.Setenv("SUPABASE_JWT_SECRET", "test-secret")
	t.Setenv("APP_TIMEZONE", "")
	t.Setenv("DAILY_DIGEST_ENABLED", "")
	t.Setenv("DAILY_DIGEST_HOUR", "")

	cfg, err := config.Load()
	if err != nil {
		t.Fatalf("default config: %v", err)
	}
	if cfg.AppTimezone != "Asia/Manila" {
		t.Fatalf("default APP_TIMEZONE = %q", cfg.AppTimezone)
	}
	if !cfg.DailyDigestEnabled {
		t.Fatal("default DAILY_DIGEST_ENABLED = false, want true")
	}
	if cfg.DailyDigestHour != 8 {
		t.Fatalf("default DAILY_DIGEST_HOUR = %d, want 8", cfg.DailyDigestHour)
	}
	if got := cfg.Location().String(); got != "Asia/Manila" {
		t.Fatalf("default location = %q", got)
	}

	t.Setenv("APP_TIMEZONE", "UTC")
	t.Setenv("DAILY_DIGEST_ENABLED", "false")
	t.Setenv("DAILY_DIGEST_HOUR", "23")
	cfg, err = config.Load()
	if err != nil {
		t.Fatalf("custom config: %v", err)
	}
	if cfg.AppTimezone != "UTC" || cfg.DailyDigestEnabled || cfg.DailyDigestHour != 23 {
		t.Fatalf("custom digest config = %q/%v/%d", cfg.AppTimezone, cfg.DailyDigestEnabled, cfg.DailyDigestHour)
	}
	if got := cfg.Location().String(); got != "UTC" {
		t.Fatalf("custom location = %q", got)
	}

	t.Setenv("DAILY_DIGEST_ENABLED", "true")
	t.Setenv("DAILY_DIGEST_HOUR", "24")
	if _, err := config.Load(); err == nil {
		t.Fatal("DAILY_DIGEST_HOUR=24 must be rejected")
	}
	t.Setenv("DAILY_DIGEST_HOUR", "-1")
	if _, err := config.Load(); err == nil {
		t.Fatal("DAILY_DIGEST_HOUR=-1 must be rejected")
	}
	t.Setenv("DAILY_DIGEST_HOUR", "8")
	t.Setenv("APP_TIMEZONE", "Not/AZone")
	if _, err := config.Load(); err == nil {
		t.Fatal("invalid APP_TIMEZONE must be rejected")
	}
}
