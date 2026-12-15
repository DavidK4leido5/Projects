package store

import (
	"context"
	"errors"
	"sort"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/notification"
	"github.com/davidk4leido5/taskflow-api/internal/queue"
)

const taskColumns = `
	id::text, board_id::text, title, subtitle, description, status, priority,
	to_char(due_at, 'YYYY-MM-DD') as due_at, notify_email, task_type, pull_request_url,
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
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return s.withTaskRelations(ctx, tasks)
}

func (s *Store) CreateTask(ctx context.Context, task model.Task) (model.Task, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Task{}, err
	}
	defer tx.Rollback(ctx)

	taskType := task.TaskType
	if taskType == "" {
		taskType = model.TaskTypeGeneric
	}
	row := tx.QueryRow(ctx, `
		insert into taskflow.tasks
			(board_id, title, subtitle, description, status, priority, due_at, notify_email,
			 task_type, pull_request_url, created_by, created_by_email)
		values ($1, $2, $3, $4, $5, $6, $7::text::date, $8, $9, $10, $11, $12)
		returning `+taskColumns,
		task.BoardID, task.Title, task.Subtitle, task.Description, task.Status, task.Priority,
		task.DueAt, task.NotifyEmail, taskType, task.PullRequestURL,
		task.CreatedBy, task.CreatedByEmail,
	)
	created, err := scanTask(row)
	if err != nil {
		return model.Task{}, err
	}
	withRelations, err := s.withTaskRelations(ctx, []model.Task{created})
	if err != nil {
		return model.Task{}, err
	}
	created = withRelations[0]

	if err := s.addActivity(ctx, tx, created.ID, task.CreatedBy, task.CreatedByEmail, "task.created", "created this task", map[string]any{}); err != nil {
		return model.Task{}, err
	}

	// Phase 1 sends no notification for task creation; the legacy queue send
	// was replaced by the notification_events batch flow.
	if err := tx.Commit(ctx); err != nil {
		return model.Task{}, err
	}
	return created, nil
}

type TaskPatch struct {
	BoardID          *string
	Title            *string
	Subtitle         *string
	Description      *string
	Status           *string
	Priority         *string
	TaskType         *string
	PullRequestURL   *string
	ClearPullRequest bool
	DueAt            *string
	ClearDue         bool
	NotifyEmail      *string
	ClearNotify      bool
}

func (s *Store) UpdateTask(ctx context.Context, id, actorID, actorEmail string, patch TaskPatch) (model.Task, error) {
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

	before := taskSnapshot{
		BoardID: existing.BoardID, Title: existing.Title, Description: existing.Description,
		Status: existing.Status, Priority: existing.Priority, DueAt: existing.DueAt,
	}

	clearChecklist := false
	if patch.TaskType != nil {
		taskType := *patch.TaskType
		if taskType != existing.TaskType && taskType == model.TaskTypeGeneric {
			existing.PullRequestURL = nil
			if _, err := tx.Exec(ctx, `
				update taskflow.checklist_items
				set commit_sha = null, completed = false
				where task_id = $1
			`, id); err != nil {
				return model.Task{}, err
			}
			clearChecklist = true
		}
		existing.TaskType = taskType
	}
	if patch.ClearPullRequest {
		existing.PullRequestURL = nil
	} else if patch.PullRequestURL != nil {
		existing.PullRequestURL = patch.PullRequestURL
	}
	if patch.Status != nil && developerStatusNeedsCommitSHA(existing.TaskType, *patch.Status) {
		var missing int
		if err := tx.QueryRow(ctx, `
			select count(*)::int
			from taskflow.checklist_items
			where task_id = $1 and commit_sha is null
		`, id).Scan(&missing); err != nil {
			return model.Task{}, err
		}
		if missing > 0 {
			return model.Task{}, ErrIncompleteDeveloperTask
		}
	}

	if patch.BoardID != nil {
		existing.BoardID = *patch.BoardID
	}
	if patch.Title != nil {
		existing.Title = strings.TrimSpace(*patch.Title)
	}
	if patch.Subtitle != nil {
		existing.Subtitle = strings.TrimSpace(*patch.Subtitle)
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
		trimmed := strings.TrimSpace(*patch.DueAt)
		if trimmed == "" {
			existing.DueAt = nil
		} else {
			parsed, parseErr := time.Parse("2006-01-02", trimmed)
			if parseErr != nil {
				return model.Task{}, ErrInvalidDueDate
			}
			normalized := parsed.Format("2006-01-02")
			existing.DueAt = &normalized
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
		set board_id = $2, title = $3, subtitle = $4, description = $5, status = $6, priority = $7,
			due_at = $8::text::date,
			notify_email = $9, completed_at = $10,
			task_type = $11, pull_request_url = $12, updated_at = now()
		where id = $1 and deleted_at is null
		returning `+taskColumns,
		id, existing.BoardID, existing.Title, existing.Subtitle, existing.Description, existing.Status, existing.Priority,
		existing.DueAt, existing.NotifyEmail, existing.CompletedAt,
		existing.TaskType, existing.PullRequestURL,
	)
	updated, err := scanTask(row)
	if err != nil {
		return model.Task{}, err
	}
	withRelations, err := s.withTaskRelations(ctx, []model.Task{updated})
	if err != nil {
		return model.Task{}, err
	}
	updated = withRelations[0]
	if clearChecklist {
		// The bulk update above is still uncommitted, so the relation load on a
		// separate connection sees the old values. Keep the response in sync.
		for i := range updated.Checklist {
			updated.Checklist[i].CommitSHA = nil
			updated.Checklist[i].Completed = false
		}
	}

	after := taskSnapshot{
		BoardID: updated.BoardID, Title: updated.Title, Description: updated.Description,
		Status: updated.Status, Priority: updated.Priority, DueAt: updated.DueAt,
	}
	changes := make([]notification.Change, 0, 4)
	for _, line := range diffTaskActivity(before, after) {
		if err := s.addActivity(ctx, tx, updated.ID, actorID, actorEmail, line.Type, line.Text, line.Payload); err != nil {
			return model.Task{}, err
		}
		changes = append(changes, notification.Change{
			Type: line.Type,
			From: payloadString(line.Payload, "from"),
			To:   payloadString(line.Payload, "to"),
		})
	}
	if len(changes) > 0 {
		if err := s.addNotificationEvent(ctx, tx, updated.BoardID, updated.ID, actorID,
			notification.EventTaskUpdated, notification.UpdatePayload(changes)); err != nil {
			return model.Task{}, err
		}
	}

	// Phase 1 sends no legacy queue event for task updates; the batched
	// notification_events path above replaces it.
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
	if _, err := scanTask(row); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return ErrNotFound
		}
		return err
	}
	// Phase 1 sends no notification for task deletion.
	return tx.Commit(ctx)
}

type rowScanner interface {
	Scan(dest ...any) error
}

func scanTask(row rowScanner) (model.Task, error) {
	var task model.Task
	err := row.Scan(
		&task.ID, &task.BoardID, &task.Title, &task.Subtitle, &task.Description, &task.Status, &task.Priority,
		&task.DueAt, &task.NotifyEmail, &task.TaskType, &task.PullRequestURL,
		&task.CreatedBy, &task.CreatedByEmail,
		&task.CreatedAt, &task.UpdatedAt, &task.CompletedAt,
	)
	return task, err
}

const checklistColumns = `
	id::text, task_id::text, label, completed, position, commit_sha
`

func scanChecklistItem(row rowScanner) (model.ChecklistItem, error) {
	var item model.ChecklistItem
	err := row.Scan(
		&item.ID, &item.TaskID, &item.Label, &item.Completed, &item.Position, &item.CommitSHA,
	)
	return item, err
}

var (
	ErrNotFound                = errors.New("task not found")
	ErrInvalidDueDate          = errors.New("dueAt must be a YYYY-MM-DD date")
	ErrNotDeveloperTask        = errors.New("task is not a developer task")
	ErrCommitSHARequired       = errors.New("commitSha is required to complete a developer checklist item")
	ErrIncompleteDeveloperTask = errors.New("developer task checklist items need a commitSha before in_review or done")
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
		on conflict do nothing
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

func (s *Store) TaskDescription(ctx context.Context, id string) (string, error) {
	var description string
	err := s.pool.QueryRow(ctx, `
		select description from taskflow.tasks where id = $1 and deleted_at is null
	`, id).Scan(&description)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return description, err
}

func (s *Store) TaskByID(ctx context.Context, id string) (model.Task, error) {
	row := s.pool.QueryRow(ctx, `
		select `+taskColumns+` from taskflow.tasks where id = $1 and deleted_at is null
	`, id)
	task, err := scanTask(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Task{}, ErrNotFound
	}
	if err != nil {
		return model.Task{}, err
	}
	tasks, err := s.withTaskRelations(ctx, []model.Task{task})
	if err != nil {
		return model.Task{}, err
	}
	return tasks[0], nil
}

func (s *Store) RawPool() *pgxpool.Pool { return s.pool }

func (s *Store) withTaskRelations(ctx context.Context, tasks []model.Task) ([]model.Task, error) {
	if len(tasks) == 0 {
		return tasks, nil
	}

	ids := make([]string, len(tasks))
	byID := make(map[string]*model.Task, len(tasks))
	for i := range tasks {
		ids[i] = tasks[i].ID
		byID[tasks[i].ID] = &tasks[i]
		tasks[i].Checklist = []model.ChecklistItem{}
		tasks[i].Labels = []model.Label{}
		tasks[i].Assignees = []model.Assignee{}
	}

	checkRows, err := s.pool.Query(ctx, `
		select `+checklistColumns+`
		from taskflow.checklist_items
		where task_id = any($1::uuid[])
		order by position, created_at
	`, ids)
	if err != nil {
		return nil, err
	}
	defer checkRows.Close()
	for checkRows.Next() {
		item, err := scanChecklistItem(checkRows)
		if err != nil {
			return nil, err
		}
		if task := byID[item.TaskID]; task != nil {
			task.Checklist = append(task.Checklist, item)
		}
	}
	if err := checkRows.Err(); err != nil {
		return nil, err
	}

	labelRows, err := s.pool.Query(ctx, `
		select tl.task_id::text, l.id::text, l.name, l.tone
		from taskflow.task_labels tl
		join taskflow.labels l on l.id = tl.label_id
		where tl.task_id = any($1::uuid[])
		order by l.name
	`, ids)
	if err != nil {
		return nil, err
	}
	defer labelRows.Close()
	for labelRows.Next() {
		var taskID string
		var label model.Label
		if err := labelRows.Scan(&taskID, &label.ID, &label.Name, &label.Tone); err != nil {
			return nil, err
		}
		if task := byID[taskID]; task != nil {
			task.Labels = append(task.Labels, label)
		}
	}
	if err := labelRows.Err(); err != nil {
		return nil, err
	}

	assigneeRows, err := s.pool.Query(ctx, `
		select task_id::text, user_id::text, email from taskflow.task_assignees where task_id = any($1::uuid[])
	`, ids)
	if err != nil {
		return nil, err
	}
	defer assigneeRows.Close()
	for assigneeRows.Next() {
		var taskID string
		var assignee model.Assignee
		if err := assigneeRows.Scan(&taskID, &assignee.UserID, &assignee.Email); err != nil {
			return nil, err
		}
		if task := byID[taskID]; task != nil {
			task.Assignees = append(task.Assignees, assignee)
		}
	}
	if err := assigneeRows.Err(); err != nil {
		return nil, err
	}

	countRows, err := s.pool.Query(ctx, `
		select task_id::text, count(*)::int from taskflow.comments where deleted_at is null and task_id = any($1::uuid[]) group by task_id
	`, ids)
	if err != nil {
		return nil, err
	}
	defer countRows.Close()
	for countRows.Next() {
		var taskID string
		var count int
		if err := countRows.Scan(&taskID, &count); err != nil {
			return nil, err
		}
		if task := byID[taskID]; task != nil {
			task.CommentsCount = count
		}
	}
	if err := countRows.Err(); err != nil {
		return nil, err
	}

	attachmentRows, err := s.pool.Query(ctx, `
		select task_id::text, count(*)::int from taskflow.attachments
		where deleted_at is null and task_id = any($1::uuid[])
		group by task_id
	`, ids)
	if err != nil {
		return nil, err
	}
	defer attachmentRows.Close()
	for attachmentRows.Next() {
		var taskID string
		var count int
		if err := attachmentRows.Scan(&taskID, &count); err != nil {
			return nil, err
		}
		if task := byID[taskID]; task != nil {
			task.AttachmentsCount = count
		}
	}
	return tasks, attachmentRows.Err()
}

func (s *Store) ListBoards(ctx context.Context) ([]model.Board, error) {
	rows, err := s.pool.Query(ctx, `
		select id::text, name, description, kind, tint, icon, pinned, archived, created_by::text, created_at, updated_at
		from taskflow.boards order by pinned desc, updated_at desc
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	boards := make([]model.Board, 0)
	for rows.Next() {
		var board model.Board
		if err := rows.Scan(&board.ID, &board.Name, &board.Description, &board.Kind, &board.Tint, &board.Icon, &board.Pinned, &board.Archived, &board.CreatedBy, &board.CreatedAt, &board.UpdatedAt); err != nil {
			return nil, err
		}
		boards = append(boards, board)
	}
	return boards, rows.Err()
}

func (s *Store) CreateBoard(ctx context.Context, board model.Board) (model.Board, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Board{}, err
	}
	defer tx.Rollback(ctx)

	row := tx.QueryRow(ctx, `
		insert into taskflow.boards (name, description, kind, tint, icon, pinned, archived, created_by)
		values ($1, $2, $3, $4, $5, $6, $7, $8)
		returning id::text, name, description, kind, tint, icon, pinned, archived, created_by::text, created_at, updated_at
	`, board.Name, board.Description, board.Kind, board.Tint, board.Icon, board.Pinned, board.Archived, board.CreatedBy)
	created, err := scanBoard(row)
	if err != nil {
		return model.Board{}, err
	}
	if _, err := tx.Exec(ctx, `
		insert into taskflow.board_members (board_id, user_id) values ($1, $2)
		on conflict (board_id, user_id) do nothing
	`, created.ID, board.CreatedBy); err != nil {
		return model.Board{}, err
	}
	created.Role = "ADMIN"
	created.MemberCount = 1
	return created, tx.Commit(ctx)
}

type BoardPatch struct {
	Name        *string
	Description *string
	Kind        *string
	Tint        *string
	Icon        *string
	Pinned      *bool
	Archived    *bool
}

func (s *Store) UpdateBoard(ctx context.Context, id string, patch BoardPatch) (model.Board, error) {
	row := s.pool.QueryRow(ctx, `
		update taskflow.boards set
			name = coalesce($2, name),
			description = coalesce($3, description),
			kind = coalesce($4, kind),
			tint = coalesce($5, tint),
			icon = coalesce($6, icon),
			pinned = coalesce($7, pinned),
			archived = coalesce($8, archived),
			updated_at = now()
		where id = $1
		returning id::text, name, description, kind, tint, icon, pinned, archived, created_by::text, created_at, updated_at
	`, id, patch.Name, patch.Description, patch.Kind, patch.Tint, patch.Icon, patch.Pinned, patch.Archived)
	board, err := scanBoard(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Board{}, ErrNotFound
	}
	return board, err
}

func (s *Store) DeleteBoard(ctx context.Context, id string) error {
	tag, err := s.pool.Exec(ctx, `delete from taskflow.boards where id = $1`, id)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	return nil
}

func (s *Store) ListLabels(ctx context.Context) ([]model.Label, error) {
	rows, err := s.pool.Query(ctx, `select id::text, name, tone from taskflow.labels order by name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	labels := make([]model.Label, 0)
	for rows.Next() {
		var label model.Label
		if err := rows.Scan(&label.ID, &label.Name, &label.Tone); err != nil {
			return nil, err
		}
		labels = append(labels, label)
	}
	return labels, rows.Err()
}

func (s *Store) SetTaskLabels(ctx context.Context, taskID, actorID, actorEmail string, labelIDs []string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	boardID, err := taskBoardID(ctx, tx, taskID)
	if err != nil {
		return err
	}

	existing := map[string]string{}
	rows, err := tx.Query(ctx, `
		select l.id::text, l.name
		from taskflow.task_labels tl
		join taskflow.labels l on l.id = tl.label_id
		where tl.task_id = $1
	`, taskID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id, name string
		if err := rows.Scan(&id, &name); err != nil {
			rows.Close()
			return err
		}
		existing[id] = name
	}
	rows.Close()

	if _, err := tx.Exec(ctx, `delete from taskflow.task_labels where task_id = $1`, taskID); err != nil {
		return err
	}

	wanted := map[string]string{}
	for _, labelID := range labelIDs {
		var name string
		if err := tx.QueryRow(ctx, `select name from taskflow.labels where id = $1`, labelID).Scan(&name); err != nil {
			if errors.Is(err, pgx.ErrNoRows) {
				return ErrNotFound
			}
			return err
		}
		wanted[labelID] = name
		if _, err := tx.Exec(ctx, `
			insert into taskflow.task_labels (task_id, label_id) values ($1, $2)
			on conflict do nothing
		`, taskID, labelID); err != nil {
			return err
		}
	}

	addedNames := make([]string, 0, len(wanted))
	for id, name := range wanted {
		if _, ok := existing[id]; ok {
			continue
		}
		addedNames = append(addedNames, name)
		if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.label_added",
			"added label "+name, map[string]any{"label": name}); err != nil {
			return err
		}
	}
	removedNames := make([]string, 0, len(existing))
	for id, name := range existing {
		if _, ok := wanted[id]; ok {
			continue
		}
		removedNames = append(removedNames, name)
		if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.label_removed",
			"removed label "+name, map[string]any{"label": name}); err != nil {
			return err
		}
	}
	if len(addedNames) > 0 || len(removedNames) > 0 {
		sort.Strings(addedNames)
		sort.Strings(removedNames)
		if err := s.addNotificationEvent(ctx, tx, boardID, taskID, actorID,
			notification.EventLabelsChanged, notification.LabelsPayload(addedNames, removedNames)); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (s *Store) SetTaskAssignees(ctx context.Context, taskID, actorID, actorEmail string, users []model.Assignee) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	boardID, err := taskBoardID(ctx, tx, taskID)
	if err != nil {
		return err
	}

	existing := map[string]string{}
	rows, err := tx.Query(ctx, `select user_id::text, email from taskflow.task_assignees where task_id = $1`, taskID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var id, email string
		if err := rows.Scan(&id, &email); err != nil {
			rows.Close()
			return err
		}
		existing[id] = email
	}
	rows.Close()

	if _, err := tx.Exec(ctx, `delete from taskflow.task_assignees where task_id = $1`, taskID); err != nil {
		return err
	}
	wanted := map[string]string{}
	for _, user := range users {
		wanted[user.UserID] = user.Email
		if _, err := tx.Exec(ctx, `
			insert into taskflow.task_assignees (task_id, user_id, email) values ($1, $2, $3)
			on conflict do nothing
		`, taskID, user.UserID, user.Email); err != nil {
			return err
		}
		// Assignees follow their task automatically. Manual Follow choices are
		// preserved via auto_subscribed=false; unassigning only removes the
		// automatic row.
		if _, err := tx.Exec(ctx, `
			insert into taskflow.task_watchers (task_id, user_id, auto_subscribed)
			values ($1, $2, true)
			on conflict (task_id, user_id) do nothing
		`, taskID, user.UserID); err != nil {
			return err
		}
	}
	addedIDs := make([]string, 0, len(wanted))
	for id, email := range wanted {
		if _, ok := existing[id]; ok {
			continue
		}
		addedIDs = append(addedIDs, id)
		if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.assignee_added",
			"assigned this task to "+workspaceName(email), map[string]any{"email": email}); err != nil {
			return err
		}
	}
	removedIDs := make([]string, 0, len(existing))
	for id, email := range existing {
		if _, ok := wanted[id]; ok {
			continue
		}
		removedIDs = append(removedIDs, id)
		if _, err := tx.Exec(ctx, `
			delete from taskflow.task_watchers
			where task_id = $1 and user_id = $2 and auto_subscribed
		`, taskID, id); err != nil {
			return err
		}
		if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.assignee_removed",
			"unassigned "+workspaceName(email), map[string]any{"email": email}); err != nil {
			return err
		}
	}
	if len(addedIDs) > 0 || len(removedIDs) > 0 {
		sort.Strings(addedIDs)
		sort.Strings(removedIDs)
		if err := s.addNotificationEvent(ctx, tx, boardID, taskID, actorID,
			notification.EventAssigneesChanged, notification.AssigneesPayload(addedIDs, removedIDs)); err != nil {
			return err
		}
	}

	return tx.Commit(ctx)
}

func (s *Store) ListComments(ctx context.Context, taskID string) ([]model.Comment, error) {
	rows, err := s.pool.Query(ctx, `
		select id::text, task_id::text, author_id::text, author_email, body, created_at
		from taskflow.comments where task_id = $1 and deleted_at is null order by created_at
	`, taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	comments := make([]model.Comment, 0)
	for rows.Next() {
		var comment model.Comment
		if err := rows.Scan(&comment.ID, &comment.TaskID, &comment.AuthorID, &comment.AuthorEmail, &comment.Body, &comment.CreatedAt); err != nil {
			return nil, err
		}
		comments = append(comments, comment)
	}
	return comments, rows.Err()
}

func (s *Store) CreateComment(ctx context.Context, comment model.Comment) (model.Comment, error) {
	row := s.pool.QueryRow(ctx, `
		insert into taskflow.comments (task_id, author_id, author_email, body, body_html, plain_text)
		values ($1, $2, $3, $4, $4, $4)
		returning id::text, task_id::text, author_id::text, author_email, body, created_at
	`, comment.TaskID, comment.AuthorID, comment.AuthorEmail, comment.Body)
	var created model.Comment
	err := row.Scan(&created.ID, &created.TaskID, &created.AuthorID, &created.AuthorEmail, &created.Body, &created.CreatedAt)
	return created, err
}

func (s *Store) AddChecklistItem(ctx context.Context, taskID, label, actorID, actorEmail string) (model.ChecklistItem, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.ChecklistItem{}, err
	}
	defer tx.Rollback(ctx)

	boardID, err := taskBoardID(ctx, tx, taskID)
	if err != nil {
		return model.ChecklistItem{}, err
	}

	row := tx.QueryRow(ctx, `
		insert into taskflow.checklist_items (task_id, label, position)
		values ($1, $2, coalesce((select max(position) + 1 from taskflow.checklist_items where task_id = $1), 0))
		returning `+checklistColumns,
		taskID, label)
	item, err := scanChecklistItem(row)
	if err != nil {
		return model.ChecklistItem{}, err
	}
	if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.checklist_added",
		"added checklist item \""+checklistItemSnippet(label)+"\"", map[string]any{"label": label}); err != nil {
		return model.ChecklistItem{}, err
	}
	if err := s.addNotificationEvent(ctx, tx, boardID, taskID, actorID,
		notification.EventChecklistAdded, notification.ChecklistPayload(label)); err != nil {
		return model.ChecklistItem{}, err
	}
	return item, tx.Commit(ctx)
}

type ChecklistItemPatch struct {
	Label          *string
	Completed      *bool
	CommitSHA      *string
	ClearCommitSHA bool
}

type ChecklistItemUpdate struct {
	Item            model.ChecklistItem
	BeforeCommitSHA *string
}

func (s *Store) UpdateChecklistItem(ctx context.Context, id string, patch ChecklistItemPatch, actorID, actorEmail string) (ChecklistItemUpdate, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return ChecklistItemUpdate{}, err
	}
	defer tx.Rollback(ctx)

	var before model.ChecklistItem
	var taskType, boardID string
	err = tx.QueryRow(ctx, `
		select ci.id::text, ci.task_id::text, ci.label, ci.completed, ci.position, ci.commit_sha, t.task_type, t.board_id::text
		from taskflow.checklist_items ci
		join taskflow.tasks t on t.id = ci.task_id
		where ci.id = $1
		for update of ci
	`, id).Scan(
		&before.ID, &before.TaskID, &before.Label, &before.Completed, &before.Position,
		&before.CommitSHA, &taskType, &boardID,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return ChecklistItemUpdate{}, ErrNotFound
	}
	if err != nil {
		return ChecklistItemUpdate{}, err
	}

	item := before
	if patch.Label != nil {
		item.Label = *patch.Label
	}
	item.CommitSHA, item.Completed, err = resolveChecklistState(taskType, before.CommitSHA, before.Completed, patch)
	if err != nil {
		return ChecklistItemUpdate{}, err
	}

	row := tx.QueryRow(ctx, `
		update taskflow.checklist_items
		set label = $2, completed = $3, commit_sha = $4
		where id = $1
		returning `+checklistColumns,
		id, item.Label, item.Completed, item.CommitSHA)
	item, err = scanChecklistItem(row)
	if err != nil {
		return ChecklistItemUpdate{}, err
	}
	if before.Completed != item.Completed {
		activityType := "task.checklist_completed"
		text := "completed checklist item \"" + checklistItemSnippet(item.Label) + "\""
		if !item.Completed {
			activityType = "task.checklist_reopened"
			text = "reopened checklist item \"" + checklistItemSnippet(item.Label) + "\""
		}
		if err := s.addActivity(ctx, tx, item.TaskID, actorID, actorEmail, activityType, text, map[string]any{"label": item.Label}); err != nil {
			return ChecklistItemUpdate{}, err
		}
		if err := s.addNotificationEvent(ctx, tx, boardID, item.TaskID, actorID,
			activityType, notification.ChecklistPayload(item.Label)); err != nil {
			return ChecklistItemUpdate{}, err
		}
	}
	if before.Label != item.Label {
		if err := s.addActivity(ctx, tx, item.TaskID, actorID, actorEmail, "task.checklist_renamed",
			"renamed a checklist item", map[string]any{"from": before.Label, "to": item.Label}); err != nil {
			return ChecklistItemUpdate{}, err
		}
		if err := s.addNotificationEvent(ctx, tx, boardID, item.TaskID, actorID,
			notification.EventChecklistRenamed, notification.ChecklistRenamePayload(before.Label, item.Label)); err != nil {
			return ChecklistItemUpdate{}, err
		}
	}
	return ChecklistItemUpdate{Item: item, BeforeCommitSHA: before.CommitSHA}, tx.Commit(ctx)
}

func (s *Store) DeleteChecklistItem(ctx context.Context, id, actorID, actorEmail string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	row := tx.QueryRow(ctx, `
		select `+checklistColumns+`
		from taskflow.checklist_items where id = $1
	`, id)
	item, err := scanChecklistItem(row)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	boardID, err := taskBoardID(ctx, tx, item.TaskID)
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `delete from taskflow.checklist_items where id = $1`, id); err != nil {
		return err
	}
	if err := s.addActivity(ctx, tx, item.TaskID, actorID, actorEmail, "task.checklist_deleted",
		"deleted checklist item \""+checklistItemSnippet(item.Label)+"\"", map[string]any{"label": item.Label}); err != nil {
		return err
	}
	if err := s.addNotificationEvent(ctx, tx, boardID, item.TaskID, actorID,
		notification.EventChecklistDeleted, notification.ChecklistPayload(item.Label)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) ReorderChecklist(ctx context.Context, taskID string, ids []string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)
	for position, id := range ids {
		if _, err := tx.Exec(ctx, `update taskflow.checklist_items set position = $1 where id = $2 and task_id = $3`, position, id, taskID); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

// developerStatusNeedsCommitSHA reports whether moving a task of taskType to
// status is gated on every checklist item having a commit SHA.
func developerStatusNeedsCommitSHA(taskType, status string) bool {
	return taskType == model.TaskTypeDeveloper && (status == "in_review" || status == "done")
}

// resolveChecklistState applies the developer checklist rules to a patch and
// returns the resulting commit SHA and completed flag.
func resolveChecklistState(taskType string, currentCommit *string, currentCompleted bool, patch ChecklistItemPatch) (*string, bool, error) {
	if taskType != model.TaskTypeDeveloper {
		if patch.CommitSHA != nil || patch.ClearCommitSHA {
			return currentCommit, currentCompleted, ErrNotDeveloperTask
		}
		if patch.Completed != nil {
			currentCompleted = *patch.Completed
		}
		return currentCommit, currentCompleted, nil
	}
	if patch.ClearCommitSHA {
		return nil, false, nil
	}
	if patch.CommitSHA != nil {
		return patch.CommitSHA, true, nil
	}
	completed := currentCompleted
	if patch.Completed != nil {
		completed = *patch.Completed
	}
	if completed && (currentCommit == nil || strings.TrimSpace(*currentCommit) == "") {
		return currentCommit, false, ErrCommitSHARequired
	}
	return currentCommit, completed, nil
}

func scanBoard(row rowScanner) (model.Board, error) {
	var board model.Board
	err := row.Scan(&board.ID, &board.Name, &board.Description, &board.Kind, &board.Tint, &board.Icon, &board.Pinned, &board.Archived, &board.CreatedBy, &board.CreatedAt, &board.UpdatedAt)
	return board, err
}
