package config

import (
	"errors"
	"fmt"
	"os"
	"strconv"
	"strings"
	"time"
	_ "time/tzdata"
)

type Config struct {
	Port              string
	DatabaseURL       string
	JWTSecret         string
	SupabaseURL       string
	SupabaseSecret    string
	JWKSURL           string
	CORSOrigins       []string
	RunWorkers        bool
	PollInterval      time.Duration
	MaxRetries        int
	EmailProvider     string
	ResendAPIKey      string
	BrevoAPIKey       string
	EmailFrom         string
	EmailReplyTo      string
	AppURL            string
	Environment       string
	InitialAdminEmail string

	NotificationBatchWindow    time.Duration
	NotificationFlushInterval  time.Duration
	NotificationBatchMaxEvents int
	NotificationBatchMaxAge    time.Duration
	NotificationEmailEnabled   bool

	AppTimezone        string
	DailyDigestEnabled bool
	DailyDigestHour    int

	DescriptionSweepInterval time.Duration
	DescriptionSweepGrace    time.Duration
}

func Load() (Config, error) {
	supabaseURL := strings.TrimRight(getenv("SUPABASE_URL", ""), "/")
	jwksURL := strings.TrimSpace(os.Getenv("SUPABASE_JWKS_URL"))
	if jwksURL == "" && supabaseURL != "" {
		jwksURL = supabaseURL + "/auth/v1/.well-known/jwks.json"
	}

	cfg := Config{
		Port:              getenv("PORT", "8080"),
		DatabaseURL:       os.Getenv("DATABASE_URL"),
		JWTSecret:         os.Getenv("SUPABASE_JWT_SECRET"),
		SupabaseURL:       supabaseURL,
		SupabaseSecret:    strings.TrimSpace(os.Getenv("SUPABASE_SECRET")),
		JWKSURL:           jwksURL,
		CORSOrigins:       split(getenv("CORS_ORIGINS", "http://localhost:5173")),
		RunWorkers:        getenv("RUN_WORKERS", "true") == "true",
		PollInterval:      duration(getenv("POLL_INTERVAL", "1s")),
		MaxRetries:        integer(getenv("MAX_RETRIES", "5"), 5),
		EmailProvider:     getenv("EMAIL_PROVIDER", "auto"),
		ResendAPIKey:      os.Getenv("RESEND_API_KEY"),
		BrevoAPIKey:       os.Getenv("BREVO_API_KEY"),
		EmailFrom:         getenv("EMAIL_FROM", "Taskflow <notifications@example.com>"),
		EmailReplyTo:      strings.TrimSpace(os.Getenv("EMAIL_REPLY_TO")),
		AppURL:            getenv("APP_URL", "http://localhost:5173"),
		Environment:       getenv("GO_ENV", "development"),
		InitialAdminEmail: strings.TrimSpace(os.Getenv("INITIAL_ADMIN_EMAIL")),

		NotificationBatchWindow:    durationOr(getenv("NOTIFICATION_BATCH_WINDOW", "30s"), 30*time.Second),
		NotificationFlushInterval:  durationOr(getenv("NOTIFICATION_FLUSH_INTERVAL", "5s"), 5*time.Second),
		NotificationBatchMaxEvents: integer(getenv("NOTIFICATION_BATCH_MAX_EVENTS", "25"), 25),
		NotificationBatchMaxAge:    durationOr(getenv("NOTIFICATION_BATCH_MAX_AGE", "5m"), 5*time.Minute),
		NotificationEmailEnabled:   getenv("NOTIFICATION_EMAIL_ENABLED", "true") == "true",
		AppTimezone:                getenv("APP_TIMEZONE", "Asia/Manila"),
		DailyDigestEnabled:         getenv("DAILY_DIGEST_ENABLED", "true") == "true",
		DailyDigestHour:            integer(getenv("DAILY_DIGEST_HOUR", "8"), 8),
		DescriptionSweepInterval:   durationOr(getenv("DESCRIPTION_SWEEP_INTERVAL", "1h"), time.Hour),
		DescriptionSweepGrace:      durationOr(getenv("DESCRIPTION_SWEEP_GRACE", "24h"), 24*time.Hour),
	}

	if cfg.DatabaseURL == "" {
		return Config{}, errors.New("DATABASE_URL is required")
	}
	if cfg.JWTSecret == "" && cfg.JWKSURL == "" {
		return Config{}, errors.New("SUPABASE_URL or SUPABASE_JWT_SECRET is required")
	}
	if cfg.PollInterval <= 0 {
		cfg.PollInterval = time.Second
	}
	if cfg.MaxRetries < 1 {
		cfg.MaxRetries = 5
	}
	if cfg.NotificationBatchMaxEvents < 1 {
		cfg.NotificationBatchMaxEvents = 25
	}
	if cfg.DailyDigestHour < 0 || cfg.DailyDigestHour > 23 {
		return Config{}, errors.New("DAILY_DIGEST_HOUR must be between 0 and 23")
	}
	if _, err := time.LoadLocation(cfg.AppTimezone); err != nil {
		return Config{}, fmt.Errorf("APP_TIMEZONE is invalid: %w", err)
	}
	return cfg, nil
}

// Location resolves APP_TIMEZONE to a time zone for local digest dates and
// hours. Load validates the configured value, so the fallback only matters for
// Config values built directly in tests.
func (c Config) Location() *time.Location {
	name := strings.TrimSpace(c.AppTimezone)
	if name == "" {
		name = "Asia/Manila"
	}
	if loc, err := time.LoadLocation(name); err == nil {
		return loc
	}
	return time.UTC
}

func getenv(key, fallback string) string {
	if value := strings.TrimSpace(os.Getenv(key)); value != "" {
		return value
	}
	return fallback
}

func split(value string) []string {
	parts := strings.Split(value, ",")
	out := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

func duration(value string) time.Duration {
	parsed, err := time.ParseDuration(value)
	if err != nil {
		return time.Second
	}
	return parsed
}

func durationOr(value string, fallback time.Duration) time.Duration {
	parsed, err := time.ParseDuration(value)
	if err != nil || parsed <= 0 {
		return fallback
	}
	return parsed
}

func integer(value string, fallback int) int {
	parsed, err := strconv.Atoi(value)
	if err != nil {
		return fallback
	}
	return parsed
}
