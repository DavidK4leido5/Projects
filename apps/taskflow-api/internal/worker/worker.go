package worker

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"strings"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/email"
	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/queue"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

type Worker struct {
	store      *store.Store
	queue      *queue.Client
	mailer     *email.Sender
	config     config.Config
	logger     *slog.Logger
	visibility int
	batchSize  int
}

func New(storeClient *store.Store, queueClient *queue.Client, mailer *email.Sender, cfg config.Config, logger *slog.Logger) *Worker {
	return &Worker{
		store:      storeClient,
		queue:      queueClient,
		mailer:     mailer,
		config:     cfg,
		logger:     logger,
		visibility: 60,
		batchSize:  10,
	}
}

func (w *Worker) Run(ctx context.Context) {
	if !w.config.RunWorkers {
		w.logger.Info("queue workers disabled")
		return
	}
	go w.loop(ctx, "notification_queue", w.handleNotification)
	go w.loop(ctx, "email_queue", w.handleEmail)
}

func (w *Worker) loop(ctx context.Context, queueName string, handler func(context.Context, model.Event) error) {
	ticker := time.NewTicker(w.config.PollInterval)
	defer ticker.Stop()

	for {
		if err := w.drain(ctx, queueName, handler); err != nil && !errors.Is(err, context.Canceled) {
			w.logger.Error("queue drain failed", "queue", queueName, "error", err)
		}
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
		}
	}
}

func (w *Worker) drain(ctx context.Context, queueName string, handler func(context.Context, model.Event) error) error {
	messages, err := w.queue.Read(ctx, queueName, w.visibility, w.batchSize)
	if err != nil {
		return err
	}
	for _, message := range messages {
		var event model.Event
		if err := json.Unmarshal(message.Body, &event); err != nil {
			w.logger.Warn("discarding malformed event", "queue", queueName, "messageId", message.ID, "error", err)
			_ = w.queue.Archive(ctx, queueName, message.ID)
			continue
		}
		if event.ID == "" || event.Task.ID == "" {
			w.logger.Warn("discarding incomplete event", "queue", queueName, "messageId", message.ID)
			_ = w.queue.Archive(ctx, queueName, message.ID)
			continue
		}

		if err := handler(ctx, event); err != nil {
			if message.ReadCount >= int32(w.config.MaxRetries) {
				w.logger.Error("event exhausted retries", "queue", queueName, "eventId", event.ID, "error", err)
				_ = w.queue.Archive(ctx, queueName, message.ID)
				continue
			}
			w.logger.Warn("event failed, will retry", "queue", queueName, "eventId", event.ID, "attempt", message.ReadCount, "error", err)
			continue
		}
		if err := w.queue.Delete(ctx, queueName, message.ID); err != nil {
			w.logger.Warn("processed event but could not delete queue message", "queue", queueName, "messageId", message.ID, "error", err)
		}
	}
	return nil
}

func (w *Worker) handleNotification(ctx context.Context, event model.Event) error {
	title, body := notificationCopy(event)
	if title == "" {
		return nil
	}
	notification := model.Notification{
		UserID:  event.Task.CreatedBy,
		TaskID:  stringPtr(event.Task.ID),
		EventID: event.ID,
		Kind:    event.Type,
		Title:   title,
		Body:    body,
	}
	return w.store.CreateNotification(ctx, notification)
}

func (w *Worker) handleEmail(ctx context.Context, event model.Event) error {
	if event.Type != "task.created" && event.Type != "task.due_soon" {
		return nil
	}
	if event.Task.NotifyEmail == nil || strings.TrimSpace(*event.Task.NotifyEmail) == "" {
		return nil
	}

	subject, body := emailCopy(event)
	status, alreadySent, err := w.store.ClaimEmail(ctx, event.ID, event.Task.ID, *event.Task.NotifyEmail, subject)
	if err != nil {
		return err
	}
	if alreadySent || status == "sent" {
		return nil
	}

	providerID, sendErr := w.mailer.Send(ctx, email.Message{
		To:      *event.Task.NotifyEmail,
		Subject: subject,
		Task:    event.Task.Title,
		Body:    body,
		EventID: event.ID,
	})
	if sendErr != nil {
		_ = w.store.MarkEmailFailure(ctx, event.ID, sendErr.Error())
		return sendErr
	}
	return w.store.MarkEmail(ctx, event.ID, "sent", providerID, "")
}

func notificationCopy(event model.Event) (string, string) {
	task := event.Task.Title
	switch event.Type {
	case "task.created":
		return "New task: " + task, "A task was added to the board."
	case "task.updated":
		return "Task updated: " + task, "The task details changed."
	case "task.completed":
		return "Task completed: " + task, "Nice. The task is marked done."
	case "task.deleted":
		return "Task deleted: " + task, "A task was removed from the board."
	case "task.due_soon":
		return "Due soon: " + task, "This task is due within the next hour."
	default:
		return "", ""
	}
}

func emailCopy(event model.Event) (string, string) {
	if event.Type == "task.due_soon" {
		return "Task due soon: " + event.Task.Title, "Your task is due within the next hour."
	}
	return "Task added: " + event.Task.Title, "A new task was added to your Taskflow board."
}

func stringPtr(value string) *string {
	if value == "" {
		return nil
	}
	return &value
}

func (w *Worker) HealthCheck(ctx context.Context) error {
	if err := w.store.Ping(ctx); err != nil {
		return err
	}
	return nil
}
