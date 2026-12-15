package worker

import (
	"context"
	"io"
	"log/slog"
	"testing"

	"github.com/davidk4leido5/taskflow-api/internal/model"
)

// Pre-cutover queue messages for the removed hourly due reminders must be
// acknowledged without writing a notification or sending an email.
func TestLegacyDueSoonEventsAreDiscarded(t *testing.T) {
	w := &Worker{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	notify := "owner@example.com"
	event := model.Event{
		ID:   "legacy-due-1",
		Type: "task.due_soon",
		Task: model.Task{ID: "task-1", Title: "Old task", NotifyEmail: &notify},
	}
	if err := w.handleNotification(context.Background(), event); err != nil {
		t.Fatalf("legacy due notification should be discarded: %v", err)
	}
	if err := w.handleEmail(context.Background(), event); err != nil {
		t.Fatalf("legacy due email should be discarded: %v", err)
	}
}
