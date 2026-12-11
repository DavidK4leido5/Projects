package worker

import (
	"context"
	"log/slog"
	"net/url"
	"regexp"
	"strings"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/storage"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

const descriptionImageBucket = "taskflow-attachments"

var descriptionImageRefPattern = regexp.MustCompile(`taskflow-image:([^\s)\"']+)`)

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
	objects, err := s.store.DescriptionImageObjectsBefore(ctx, time.Now().Add(-s.config.DescriptionSweepGrace))
	if err != nil {
		s.logger.Error("list stale description images", "error", err)
		return
	}
	if len(objects) == 0 {
		return
	}
	descriptions, err := s.store.ActiveDescriptionMarkdown(ctx)
	if err != nil {
		s.logger.Error("load active description markdown", "error", err)
		return
	}
	orphans := orphanedDescriptionImages(objects, descriptions)
	if len(orphans) == 0 {
		return
	}
	if err := s.storage.DeleteObjects(ctx, descriptionImageBucket, orphans, ""); err != nil {
		s.logger.Error("delete orphaned description images", "error", err, "count", len(orphans))
		return
	}
	s.logger.Info("deleted orphaned description images", "count", len(orphans))
}

func orphanedDescriptionImages(objects, descriptions []string) []string {
	referenced := make(map[string]struct{})
	for _, description := range descriptions {
		for _, match := range descriptionImageRefPattern.FindAllStringSubmatch(description, -1) {
			decoded, err := url.PathUnescape(match[1])
			if err == nil && decoded != "" {
				referenced[decoded] = struct{}{}
			}
		}
	}

	orphans := make([]string, 0)
	for _, object := range objects {
		if _, ok := referenced[strings.TrimSpace(object)]; !ok {
			orphans = append(orphans, object)
		}
	}
	return orphans
}
