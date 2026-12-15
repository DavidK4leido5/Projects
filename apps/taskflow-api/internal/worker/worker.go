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
	"github.com/davidk4leido5/taskflow-api/internal/notification"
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
	go w.loop(ctx, "notification_queue", w.handleNotificationMessage)
	go w.loop(ctx, "email_queue", w.handleEmailMessage)
	go w.notificationBatchLoop(ctx)
	go w.dailyDigestLoop(ctx)
}

type queueHandler func(context.Context, []byte) error

func (w *Worker) loop(ctx context.Context, queueName string, handler queueHandler) {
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

func (w *Worker) drain(ctx context.Context, queueName string, handler queueHandler) error {
	messages, err := w.queue.Read(ctx, queueName, w.visibility, w.batchSize)
	if err != nil {
		return err
	}
	for _, message := range messages {
		if err := handler(ctx, message.Body); err != nil {
			if message.ReadCount >= int32(w.config.MaxRetries) {
				w.logger.Error("queue message exhausted retries", "queue", queueName, "messageId", message.ID, "error", err)
				_ = w.queue.Archive(ctx, queueName, message.ID)
				continue
			}
			w.logger.Warn("queue message failed, will retry", "queue", queueName, "messageId", message.ID, "attempt", message.ReadCount, "error", err)
			continue
		}
		if err := w.queue.Delete(ctx, queueName, message.ID); err != nil {
			w.logger.Warn("processed queue message but could not delete it", "queue", queueName, "messageId", message.ID, "error", err)
		}
	}
	return nil
}

func (w *Worker) handleNotificationMessage(ctx context.Context, body []byte) error {
	var event model.Event
	if err := json.Unmarshal(body, &event); err != nil {
		w.logger.Warn("discarding malformed notification message", "error", err)
		return nil
	}
	if event.ID == "" || event.Task.ID == "" {
		w.logger.Warn("discarding incomplete notification message", "eventId", event.ID)
		return nil
	}
	return w.handleNotification(ctx, event)
}

func (w *Worker) handleEmailMessage(ctx context.Context, body []byte) error {
	var probe struct {
		Kind string `json:"kind"`
	}
	if err := json.Unmarshal(body, &probe); err != nil {
		w.logger.Warn("discarding malformed email message", "error", err)
		return nil
	}
	if probe.Kind == notification.KindCommentMention {
		var job notification.EmailJob
		if err := json.Unmarshal(body, &job); err != nil {
			w.logger.Warn("discarding malformed mention email", "error", err)
			return nil
		}
		if !validMentionEmail(job) {
			w.logger.Warn("discarding incomplete mention email",
				"batchId", job.BatchID, "taskId", job.TaskID, "boardId", job.BoardID)
			return nil
		}
		return w.handleMentionEmail(ctx, job)
	}
	if probe.Kind == notification.KindNotificationBatch {
		var job notification.EmailJob
		if err := json.Unmarshal(body, &job); err != nil {
			w.logger.Warn("discarding malformed batch email", "error", err)
			return nil
		}
		if !validBatchEmail(job) {
			w.logger.Warn("discarding incomplete batch email",
				"batchId", job.BatchID, "taskId", job.TaskID, "boardId", job.BoardID)
			return nil
		}
		return w.handleBatchEmail(ctx, job)
	}

	var event model.Event
	if err := json.Unmarshal(body, &event); err != nil {
		w.logger.Warn("discarding malformed email event", "error", err)
		return nil
	}
	if event.ID == "" || event.Task.ID == "" {
		w.logger.Warn("discarding incomplete email event", "eventId", event.ID)
		return nil
	}
	return w.handleEmail(ctx, event)
}

func (w *Worker) handleNotification(ctx context.Context, event model.Event) error {
	title, body := notificationCopy(event)
	if title == "" {
		return nil
	}
	record := model.Notification{
		UserID:  event.Task.CreatedBy,
		TaskID:  stringPtr(event.Task.ID),
		EventID: event.ID,
		Kind:    event.Type,
		Title:   title,
		Body:    body,
	}
	return w.store.CreateNotification(ctx, record)
}

func (w *Worker) handleEmail(ctx context.Context, event model.Event) error {
	if event.Type != "task.due_soon" {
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
		if email.IsPermanent(sendErr) {
			w.logger.Warn("permanent due-reminder email failure", "eventId", event.ID, "error", sendErr)
			return nil
		}
		return sendErr
	}
	return w.store.MarkEmail(ctx, event.ID, "sent", providerID, "")
}

// validBatchEmail reports whether a notification.batch envelope has enough
// scope to send and log. A board invitation has no task id, so a board id is
// accepted in its place.
func validBatchEmail(job notification.EmailJob) bool {
	return job.BatchID != "" && job.To != "" && (job.TaskID != "" || job.BoardID != "")
}

// validMentionEmail reports whether a comment.mention envelope carries every
// field the direct mention email needs. Actor, board name, and subject are
// optional because the copy falls back for each.
func validMentionEmail(job notification.EmailJob) bool {
	return strings.TrimSpace(job.BatchID) != "" &&
		strings.TrimSpace(job.To) != "" &&
		strings.TrimSpace(job.TaskID) != "" &&
		strings.TrimSpace(job.BoardID) != "" &&
		strings.TrimSpace(job.TaskTitle) != "" &&
		strings.TrimSpace(job.CommentText) != ""
}

// handleBatchEmail sends one batched notification email. email_log is claimed
// by (batch_id, to_email) so retries and duplicate queue messages are
// idempotent.
func (w *Worker) handleBatchEmail(ctx context.Context, job notification.EmailJob) error {
	status, alreadySent, err := w.store.ClaimBatchEmail(ctx, job.BatchID, job.TaskID, job.To, job.Subject)
	if err != nil {
		return err
	}
	if alreadySent || status == "sent" {
		return nil
	}

	providerID, sendErr := w.mailer.Send(ctx, email.Message{
		To:             job.To,
		Subject:        job.Subject,
		Task:           job.TaskTitle,
		Body:           notification.EmailBody(job, w.config.AppURL),
		IdempotencyKey: job.BatchID + ":" + job.To,
	})
	if sendErr != nil {
		_ = w.store.MarkBatchEmail(ctx, job.BatchID, job.To, "failed", "", sendErr.Error())
		if email.IsPermanent(sendErr) {
			w.logger.Warn("permanent batched email failure", "batchId", job.BatchID, "taskId", job.TaskID, "error", sendErr)
			return nil
		}
		return sendErr
	}
	return w.store.MarkBatchEmail(ctx, job.BatchID, job.To, "sent", providerID, "")
}

// mentionEmailSubject returns the subject queued with the mention job, or
// derives it when the enqueuer left it blank, so a valid job never sends a
// subjectless email.
func mentionEmailSubject(job notification.EmailJob) string {
	if strings.TrimSpace(job.Subject) != "" {
		return job.Subject
	}
	return notification.MentionSubject(job.ActorName, job.TaskTitle)
}

// mentionEmailMessage builds the provider message for a direct mention email.
// The idempotency key mirrors the email_log claim key (batch_id, to_email).
func mentionEmailMessage(job notification.EmailJob, subject, appURL string) email.Message {
	return email.Message{
		To:             job.To,
		Subject:        subject,
		Task:           job.TaskTitle,
		Body:           notification.MentionEmailBody(job, appURL),
		IdempotencyKey: job.BatchID + ":" + job.To,
	}
}

// handleMentionEmail sends one immediate direct comment-mention email. It
// reuses the batch email log claim so retries and duplicate queue messages are
// idempotent, but renders dedicated mention copy instead of the digest body.
func (w *Worker) handleMentionEmail(ctx context.Context, job notification.EmailJob) error {
	subject := mentionEmailSubject(job)
	status, alreadySent, err := w.store.ClaimBatchEmail(ctx, job.BatchID, job.TaskID, job.To, subject)
	if err != nil {
		return err
	}
	if alreadySent || status == "sent" {
		return nil
	}

	providerID, sendErr := w.mailer.Send(ctx, mentionEmailMessage(job, subject, w.config.AppURL))
	if sendErr != nil {
		_ = w.store.MarkBatchEmail(ctx, job.BatchID, job.To, "failed", "", sendErr.Error())
		if email.IsPermanent(sendErr) {
			w.logger.Warn("permanent mention email failure", "batchId", job.BatchID, "taskId", job.TaskID, "error", sendErr)
			return nil
		}
		return sendErr
	}
	return w.store.MarkBatchEmail(ctx, job.BatchID, job.To, "sent", providerID, "")
}

// notificationCopy is the legacy queue copy. Phase 1 batched notifications
// replaced creation/update/deletion app notifications; only due reminders still
// use the legacy queues.
func notificationCopy(event model.Event) (string, string) {
	if event.Type == "task.due_soon" {
		return "Due soon: " + event.Task.Title, "This task is due within the next hour."
	}
	return "", ""
}

func emailCopy(event model.Event) (string, string) {
	return "Task due soon: " + event.Task.Title, "Your task is due within the next hour."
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
