package worker

import (
	"context"
	"errors"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

const (
	// maxNotificationBatchesPerTick bounds one flush tick.
	maxNotificationBatchesPerTick = 25
	// pendingNotificationScanLimit bounds how many task aggregates are scanned
	// to find the ready ones.
	pendingNotificationScanLimit = 200
)

// notificationBatchLoop flushes quiet or full task batches on a fixed tick.
// It only starts when RUN_WORKERS is true because Run() returns early
// otherwise.
func (w *Worker) notificationBatchLoop(ctx context.Context) {
	interval := w.config.NotificationFlushInterval
	if interval <= 0 {
		interval = 5 * time.Second
	}
	w.flushNotificationBatches(ctx)

	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			w.flushNotificationBatches(ctx)
		}
	}
}

func (w *Worker) flushNotificationBatches(ctx context.Context) {
	options := notification.Options{
		QuietWindow: w.config.NotificationBatchWindow,
		MaxAge:      w.config.NotificationBatchMaxAge,
		MaxEvents:   w.config.NotificationBatchMaxEvents,
	}
	aggregates, err := w.store.PendingNotificationBatches(ctx, pendingNotificationScanLimit)
	if err != nil {
		if errors.Is(err, context.Canceled) {
			return
		}
		w.logger.Error("notification batch scan failed", "error", err)
		return
	}
	ready := notification.PlanReady(aggregates, time.Now().UTC(), options, maxNotificationBatchesPerTick)
	for _, aggregate := range ready {
		result, err := w.store.FlushNotificationBatch(ctx, aggregate.TaskID, options, w.config.NotificationEmailEnabled)
		if err != nil {
			if errors.Is(err, context.Canceled) {
				return
			}
			w.logger.Error("notification batch flush failed", "taskId", aggregate.TaskID, "events", aggregate.Count, "error", err)
			continue
		}
		if result.Discarded {
			w.logger.Info("notification batch discarded", "taskId", result.TaskID, "events", result.Events)
			continue
		}
		if result.Notifications == 0 && result.Emails == 0 {
			continue
		}
		w.logger.Info("notification batch flushed",
			"taskId", result.TaskID,
			"events", result.Events,
			"recipients", result.Recipients,
			"notifications", result.Notifications,
			"emails", result.Emails,
		)
	}
}
