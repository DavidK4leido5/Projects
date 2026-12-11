package main

import (
	"context"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/davidk4leido5/taskflow-api/internal/api"
	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/email"
	"github.com/davidk4leido5/taskflow-api/internal/queue"
	"github.com/davidk4leido5/taskflow-api/internal/store"
	"github.com/davidk4leido5/taskflow-api/internal/worker"
)

func main() {
	logger := slog.New(slog.NewJSONHandler(os.Stdout, nil))
	cfg, err := config.Load()
	if err != nil {
		logger.Error("invalid configuration", "error", err)
		os.Exit(1)
	}

	ctx, cancel := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer cancel()

	poolConfig, err := pgxpool.ParseConfig(cfg.DatabaseURL)
	if err != nil {
		logger.Error("invalid database URL", "error", err)
		os.Exit(1)
	}
	poolConfig.MaxConns = 5
	poolConfig.MinConns = 1
	poolConfig.MaxConnLifetime = 30 * time.Minute

	pool, err := pgxpool.NewWithConfig(ctx, poolConfig)
	if err != nil {
		logger.Error("connect to database", "error", err)
		os.Exit(1)
	}
	defer pool.Close()

	if err := pool.Ping(ctx); err != nil {
		logger.Error("database ping failed", "error", err)
		os.Exit(1)
	}

	queueClient := queue.New(pool)
	storeClient := store.New(pool, queueClient)
	if err := storeClient.EnsureInitialAdmin(ctx, cfg.InitialAdminEmail); err != nil {
		logger.Error("ensure initial admin", "error", err)
		os.Exit(1)
	}
	authenticator, err := auth.NewAuthenticator(cfg.JWTSecret, cfg.JWKSURL)
	if err != nil {
		logger.Error("configure auth", "error", err)
		os.Exit(1)
	}
	mailer, err := email.NewSender(email.Config{
		Provider:     cfg.EmailProvider,
		From:         cfg.EmailFrom,
		ReplyTo:      cfg.EmailReplyTo,
		ResendAPIKey: cfg.ResendAPIKey,
		BrevoAPIKey:  cfg.BrevoAPIKey,
	})
	if err != nil {
		logger.Error("configure email sender", "error", err)
		os.Exit(1)
	}
	logger.Info("email sender configured", "provider", mailer.Provider(), "from", cfg.EmailFrom)
	workerService := worker.New(storeClient, queueClient, mailer, cfg, logger)
	workerService.Run(ctx)
	worker.NewDescriptionSweeper(storeClient, cfg, logger).Run(ctx)

	handler := api.New(storeClient, authenticator, cfg, logger).Router()
	server := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           handler,
		ReadHeaderTimeout: 5 * time.Second,
		ReadTimeout:       15 * time.Second,
		WriteTimeout:      30 * time.Second,
		IdleTimeout:       60 * time.Second,
	}

	go func() {
		logger.Info("taskflow api listening", "port", cfg.Port, "environment", cfg.Environment)
		if err := server.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server failed", "error", err)
			cancel()
		}
	}()

	<-ctx.Done()
	shutdownCtx, shutdownCancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer shutdownCancel()
	if err := server.Shutdown(shutdownCtx); err != nil {
		logger.Error("graceful shutdown failed", "error", err)
	}
	logger.Info("taskflow api stopped")
}
