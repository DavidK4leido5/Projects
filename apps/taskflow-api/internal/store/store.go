package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/queue"
)

const taskColumns = `
	id::text, title, description, status, priority,
	due_at, notify_email,
	created_by::text, created_by_email,
	created_at, updated_at, completed_at
`

type Store struct {
	pool  *pgxpool.Pool
	queue *queue.Client
}

func New(pool *pgxpool.Pool, queueClient *queue.Client) *Store {
	return &Store{pool: pool, queue: queueClient}
}

func (s *Store) ListTasks(ctx context.Context) ([]model.Task, error) {
	rows, err := s.pool.Query(ctx, `
		select `+taskColumns+`
		from taskflow.tasks
		where deleted_at is null
		order by created_at desc
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	tasks := make([]model.Task, 0)
	for rows.Next() {
		task, err := scanTask(rows)
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, task)
	}
	return tasks, rows.Err()
}

func (s *Store) CreateTask(ctx context.Context, task model.Task) (model.Task, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Task{}, err
	}
	defer tx.Rollback(ctx)

	row := tx.QueryRow(ctx, `
		insert into taskflow.tasks
			(title, description, status, priority, due_at, notify_email, created_by, created_by_email)
		values ($1, $2, $3, $4, $5, $6, $7, $8)
		returning `+taskColumns,
		task.Title, task.Description, task.Status, task.Priority, task.DueAt, task.NotifyEmail,
		task.CreatedBy, task.CreatedByEmail,
	)
	created, err := scanTask(row)
	if err != nil {
		return model.Task{}, err
	}

	event := newEvent("task.created", task.CreatedBy, created)
	if err := s.enqueue(ctx, tx, event); err != nil {
		return model.Task{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.Task{}, err
	}
	return created, nil
}

type TaskPatch struct {
	Title       *string
	Description *string
	Status      *string
	Priority    *string
	DueAt       *string
	ClearDue    bool
	NotifyEmail *string
	ClearNotify bool
}

func (s *Store) UpdateTask(ctx context.Context, id, actorID string, patch TaskPatch) (model.Task, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Task{}, err
	}
	defer tx.Rollback(ctx)

	row := tx.QueryRow(ctx, `
		select `+taskColumns+`
		from taskflow.tasks
		where id = $1 and deleted_at is null
		for update
	`, id)
	existing, err := scanTask(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Task{}, ErrNotFound
		}
		return model.Task{}, err
	}

	if patch.Title != nil {
		existing.Title = strings.TrimSpace(*patch.Title)
	}
	if patch.Description != nil {
		existing.Description = strings.TrimSpace(*patch.Description)
	}
	if patch.Status != nil {
		existing.Status = *patch.Status
	}
	if patch.Priority != nil {
		existing.Priority = *patch.Priority
	}
	if patch.ClearDue {
		existing.DueAt = nil
	} else if patch.DueAt != nil {
		if *patch.DueAt == "" {
			existing.DueAt = nil
		} else {
			parsed, parseErr := time.Parse(time.RFC3339, *patch.DueAt)
			if parseErr != nil {
				return model.Task{}, ErrInvalidDueDate
			}
			existing.DueAt = &parsed
		}
	}
	if patch.ClearNotify {
		existing.NotifyEmail = nil
	} else if patch.NotifyEmail != nil {
		trimmed := strings.TrimSpace(*patch.NotifyEmail)
		if trimmed == "" {
			existing.NotifyEmail = nil
		} else {
			existing.NotifyEmail = &trimmed
		}
	}
	now := time.Now().UTC()
	if existing.Status == "done" {
		if existing.CompletedAt == nil {
			existing.CompletedAt = &now
		}
	} else {
		existing.CompletedAt = nil
	}

	row = tx.QueryRow(ctx, `
		update taskflow.tasks
		set title = $2, description = $3, status = $4, priority = $5,
			due_at = $6,
			reminder_sent_at = case when $6::timestamptz is distinct from due_at then null else reminder_sent_at end,
			notify_email = $7, completed_at = $8, updated_at = now()
		where id = $1 and deleted_at is null
		returning `+taskColumns,
		id, existing.Title, existing.Description, existing.Status, existing.Priority,
		existing.DueAt, existing.NotifyEmail, existing.CompletedAt,
	)
	updated, err := scanTask(row)
	if err != nil {
		return model.Task{}, err
	}

	eventType := "task.updated"
	if patch.Status != nil && updated.Status == "done" {
		eventType = "task.completed"
	}
	event := newEvent(eventType, actorID, updated)
	if err := s.enqueue(ctx, tx, event); err != nil {
		return model.Task{}, err
	}
	if err := tx.Commit(ctx); err != nil {
		return model.Task{}, err
	}
	return updated, nil
}

func (s *Store) DeleteTask(ctx context.Context, id, actorID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	row := tx.QueryRow(ctx, `
		update taskflow.tasks
		set deleted_at = now(), updated_at = now()
		where id = $1 and deleted_at is null
		returning `+taskColumns, id,
	)
	deleted, err := scanTask(row)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		return err
	}
	event := newEvent("task.deleted", actorID, deleted)
	if err := s.enqueue(ctx, tx, event); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanTask(row rowScanner) (model.Task, error) {
	var task model.Task
	err := row.Scan(
		&task.ID, &task.Title, &task.Description, &task.Status, &task.Priority,
		&task.DueAt, &task.NotifyEmail,
		&task.CreatedBy, &task.CreatedByEmail,
		&task.CreatedAt, &task.UpdatedAt, &task.CompletedAt,
	)
	return task, err
}

func (s *Store) enqueue(ctx context.Context, tx pgx.Tx, event model.Event) error {
	if err := s.queue.Send(ctx, tx, "notification_queue", event); err != nil {
		return err
	}
	return s.queue.Send(ctx, tx, "email_queue", event)
}

func newEvent(eventType, actorID string, task model.Task) model.Event {
	return model.Event{
		ID:         uuid.NewString(),
		Type:       eventType,
		OccurredAt: time.Now().UTC(),
		ActorID:    actorID,
		Task:       task,
	}
}

var (
	ErrNotFound       = errors.New("task not found")
	ErrInvalidDueDate = errors.New("dueAt must be an RFC3339 timestamp")
)

func (s *Store) Ping(ctx context.Context) error {
	var one int
	return s.pool.QueryRow(ctx, "select 1").Scan(&one)
}

func (s *Store) ClaimEmail(ctx context.Context, eventID, taskID, to, subject string) (string, bool, error) {
	var status string
	err := s.pool.QueryRow(ctx, `
		insert into taskflow.email_log (event_id, task_id, to_email, subject, status)
		values ($1, nullif($2, '')::uuid, $3, $4, 'pending')
		on conflict (event_id) do update set to_email = excluded.to_email
		returning status
	`, eventID, taskID, to, subject).Scan(&status)
	if err != nil {
		return "", false, err
	}
	return status, status == "sent", nil
}

func (s *Store) MarkEmail(ctx context.Context, eventID, status, providerID, errMessage string) error {
	_, err := s.pool.Exec(ctx, `
		update taskflow.email_log
		set status = $2, provider_id = nullif($3, ''), error = nullif($4, ''), updated_at = now()
		where event_id = $1
	`, eventID, status, providerID, errMessage)
	return err
}

func (s *Store) CreateNotification(ctx context.Context, notification model.Notification) error {
	_, err := s.pool.Exec(ctx, `
		insert into taskflow.notifications
			(user_id, task_id, event_id, kind, title, body)
		values ($1, $2, $3, $4, $5, $6)
		on conflict (event_id) do nothing
	`, notification.UserID, notification.TaskID, notification.EventID,
		notification.Kind, notification.Title, notification.Body,
	)
	return err
}

func (s *Store) MarkEmailFailure(ctx context.Context, eventID, errMessage string) error {
	_, err := s.pool.Exec(ctx, `
		update taskflow.email_log
		set status = 'failed', error = $2, updated_at = now()
		where event_id = $1
	`, eventID, errMessage)
	return err
}

func (s *Store) TaskByID(ctx context.Context, id string) (model.Task, error) {
	row := s.pool.QueryRow(ctx, `
		select `+taskColumns+` from taskflow.tasks where id = $1 and deleted_at is null
	`, id)
	task, err := scanTask(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Task{}, ErrNotFound
	}
	return task, err
}

func (s *Store) RawPool() *pgxpool.Pool { return s.pool }
