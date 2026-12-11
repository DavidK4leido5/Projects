package worker

import (
	"context"
	"log/slog"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/storage"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

const descriptionImageBucket = "taskflow-attachments"

type DescriptionSweeper struct {
	store   *store.Store
	storage *storage.Client
	config  config.Config
	logger  *slog.Logger
}

func NewDescriptionSweeper(storeClient *store.Store, cfg config.Config, logger *slog.Logger) *DescriptionSweeper {
	return &DescriptionSweeper{
		store:   storeClient,
		storage: storage.New(cfg.SupabaseURL, cfg.SupabaseSecret),
		config:  cfg,
		logger:  logger,
	}
}

func (s *DescriptionSweeper) Run(ctx context.Context) {
	if !s.config.RunWorkers {
		return
	}
	if !s.storage.Enabled("") {
		s.logger.Warn("description image sweeper disabled: SUPABASE_SECRET is not configured")
		return
	}
	s.logger.Info("description image sweeper enabled", "interval", s.config.DescriptionSweepInterval, "grace", s.config.DescriptionSweepGrace)

	go func() {
		timer := time.NewTimer(time.Minute)
		defer timer.Stop()
		select {
		case <-ctx.Done():
			return
		case <-timer.C:
		}
		s.sweep(ctx)

		ticker := time.NewTicker(s.config.DescriptionSweepInterval)
		defer ticker.Stop()
		for {
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
				s.sweep(ctx)
			}
		}
	}()
}

func (s *DescriptionSweeper) sweep(ctx context.Context) {
	objects, err := s.store.UnreferencedDescriptionImagesBefore(ctx, time.Now().Add(-s.config.DescriptionSweepGrace))
	if err != nil {
		s.logger.Error("list orphaned description images", "error", err)
		return
	}
	if len(objects) == 0 {
		return
	}
	if err := s.storage.DeleteObjects(ctx, descriptionImageBucket, objects, ""); err != nil {
		s.logger.Error("delete orphaned description images", "error", err, "count", len(objects))
		return
	}
	if err := s.store.DeleteDescriptionImageRowsByPath(ctx, objects); err != nil {
		s.logger.Error("delete orphaned description image rows", "error", err, "count", len(objects))
		return
	}
	s.logger.Info("deleted orphaned description images", "count", len(objects))
}
