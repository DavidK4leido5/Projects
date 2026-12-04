package config

import (
	"errors"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Port              string
	DatabaseURL       string
	JWTSecret         string
	SupabaseURL       string
	JWKSURL           string
	CORSOrigins       []string
	RunWorkers        bool
	PollInterval      time.Duration
	MaxRetries        int
	ResendAPIKey      string
	EmailFrom         string
	AppURL            string
	Environment       string
	InitialAdminEmail string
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
		JWKSURL:           jwksURL,
		CORSOrigins:       split(getenv("CORS_ORIGINS", "http://localhost:5173")),
		RunWorkers:        getenv("RUN_WORKERS", "true") == "true",
		PollInterval:      duration(getenv("POLL_INTERVAL", "1s")),
		MaxRetries:        integer(getenv("MAX_RETRIES", "5"), 5),
		ResendAPIKey:      os.Getenv("RESEND_API_KEY"),
		EmailFrom:         getenv("EMAIL_FROM", "Taskflow <notifications@example.com>"),
		AppURL:            getenv("APP_URL", "http://localhost:5173"),
		Environment:       getenv("GO_ENV", "development"),
		InitialAdminEmail: strings.TrimSpace(os.Getenv("INITIAL_ADMIN_EMAIL")),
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
	return cfg, nil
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

func integer(value string, fallback int) int {
	parsed, err := strconv.Atoi(value)
	if err != nil {
		return fallback
	}
	return parsed
}
