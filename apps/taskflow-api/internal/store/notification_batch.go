package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
)

// maxPendingNotificationAggregates bounds the per-tick aggregate scan.
const maxPendingNotificationAggregates = 200

// NotificationFlushResult is the compact log record for one flushed task batch.
type NotificationFlushResult struct {
	TaskID        string
	BoardID       string
	Events        int
	Recipients    int
	Notifications int
	Emails        int
	Discarded     bool
}

type notificationTask struct {
	ID      string
	BoardID string
	Title   string
	Kind    string
}

// addNotificationEvent appends one pending event to the outbox inside the
// caller's transaction, so the task write and the notification event commit or
// roll back together.
func (s *Store) addNotificationEvent(
	ctx context.Context,
	tx pgx.Tx,
	boardID, taskID, actorID, eventType string,
	payload map[string]any,
) error {
	if boardID == "" || taskID == "" || actorID == "" {
		return fmt.Errorf("notification event %s: board, task, and actor are required", eventType)
	}
	raw := []byte("{}")
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		raw = encoded
	}
	_, err := tx.Exec(ctx, `
		insert into taskflow.notification_events (board_id, task_id, actor_id, type, payload)
		values ($1, $2, $3, $4, $5::jsonb)
	`, boardID, taskID, actorID, eventType, string(raw))
	return err
}

// taskBoardID loads a live task's board inside a transaction.
func taskBoardID(ctx context.Context, tx pgx.Tx, taskID string) (string, error) {
	var boardID string
	err := tx.QueryRow(ctx, `
		select board_id::text from taskflow.tasks where id = $1 and deleted_at is null
	`, taskID).Scan(&boardID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return boardID, err
}

// PendingNotificationBatches returns per-task pending event aggregates, oldest
// first. Readiness is decided by the pure planner.
func (s *Store) PendingNotificationBatches(ctx context.Context, limit int) ([]notification.TaskAggregate, error) {
	if limit <= 0 {
		limit = maxPendingNotificationAggregates
	}
	rows, err := s.pool.Query(ctx, `
		select task_id::text, count(*)::int, min(occurred_at), max(occurred_at)
		from taskflow.notification_events
		where batch_id is null
		group by task_id
		order by min(occurred_at)
		limit $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	aggregates := make([]notification.TaskAggregate, 0, limit)
	for rows.Next() {
		var aggregate notification.TaskAggregate
		if err := rows.Scan(&aggregate.TaskID, &aggregate.Count, &aggregate.FirstAt, &aggregate.LastAt); err != nil {
			return nil, err
		}
		aggregates = append(aggregates, aggregate)
	}
	return aggregates, rows.Err()
}

// FlushNotificationBatch flushes one task's pending events in a single
// transaction: lock the events, resolve the task/board/recipients, insert one
// notification per recipient, enqueue one email job per recipient, then mark
// the events batched. Any error rolls the whole batch back.
func (s *Store) FlushNotificationBatch(
	ctx context.Context,
	taskID string,
	options notification.Options,
	emailEnabled bool,
) (NotificationFlushResult, error) {
	result := NotificationFlushResult{TaskID: taskID}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return result, err
	}
	defer tx.Rollback(ctx)

	// Transaction-scoped advisory lock for this task: another instance that
	// picked the same aggregate skips it instead of double-batching.
	var locked bool
	if err := tx.QueryRow(ctx,
		`select pg_try_advisory_xact_lock(hashtextextended($1, 0))`,
		"taskflow:notification:"+taskID,
	).Scan(&locked); err != nil {
		return result, fmt.Errorf("lock notification batch: %w", err)
	}
	if !locked {
		return result, nil
	}

	maxEvents := options.MaxEvents
	if maxEvents <= 0 {
		maxEvents = notification.DefaultOptions().MaxEvents
	}
	events, err := lockPendingNotificationEvents(ctx, tx, taskID, maxEvents)
	if err != nil {
		return result, err
	}
	if len(events) == 0 {
		return result, nil
	}
	// Re-check readiness under the lock on the database clock, matching the
	// clock that wrote occurred_at.
	var now time.Time
	if err := tx.QueryRow(ctx, `select now()`).Scan(&now); err != nil {
		return result, err
	}
	if !notification.AggregateEvents(events).Ready(now, options) {
		return result, nil
	}
	result.Events = len(events)

	task, boardName, err := notificationTaskAndBoard(ctx, tx, taskID)
	if errors.Is(err, pgx.ErrNoRows) {
		// Soft-deleted task with pending events: discard them (phase 1 does not
		// notify deletion).
		result.Discarded = true
		if err := markNotificationEventsBatched(ctx, tx, events, uuid.NewString()); err != nil {
			return result, err
		}
		return result, tx.Commit(ctx)
	}
	if err != nil {
		return result, err
	}
	result.BoardID = task.BoardID
	// Personal boards have exactly one member, the owner, and the owner is the
	// only actor allowed to change them. There is nobody else to notify, so the
	// batch is closed out without writing notification or email rows.
	if task.Kind == permissions.BoardKindPersonal {
		result.Discarded = true
		if err := markNotificationEventsBatched(ctx, tx, events, uuid.NewString()); err != nil {
			return result, err
		}
		return result, tx.Commit(ctx)
	}

	directory, err := notificationDirectory(ctx, tx, task.BoardID, task.ID)
	if err != nil {
		return result, err
	}
	if err := attachParentAuthors(ctx, tx, events); err != nil {
		return result, err
	}

	recipients := notification.ResolveRecipients(events, directory)
	result.Recipients = len(recipients)
	if len(recipients) == 0 {
		if err := markNotificationEventsBatched(ctx, tx, events, uuid.NewString()); err != nil {
			return result, err
		}
		return result, tx.Commit(ctx)
	}

	batchID := uuid.NewString()
	latestActorID := events[len(events)-1].ActorID
	names, avatars := notificationPeopleNames(directory)
	renderContext := notification.RenderContext{TaskTitle: task.Title, Names: names}

	for _, recipient := range recipients {
		copy, ok := notification.Compose(recipient, renderContext)
		if !ok {
			continue
		}
		// Kinds are recipient-specific so browser filters only match what this
		// recipient actually received.
		kinds := notification.RecipientKinds(recipient)
		kind := notification.RecipientKind(recipient)
		payload, err := json.Marshal(notificationPayload(
			task.Title, boardName, names[latestActorID], avatars[latestActorID],
			copy.Lines, copy.EventCount,
		))
		if err != nil {
			return result, err
		}
		if _, err := tx.Exec(ctx, `
			insert into taskflow.notifications
				(user_id, task_id, event_id, kind, title, body, batch_id, board_id, actor_id, kinds, payload)
			values ($1, $2, null, $3, $4, $5, $6, $7, $8, $9::text[], $10::jsonb)
			on conflict (batch_id, user_id) where batch_id is not null do nothing
		`, recipient.UserID, task.ID, kind, task.Title, strings.Join(copy.Lines, "\n"),
			batchID, task.BoardID, latestActorID, kinds, string(payload)); err != nil {
			return result, err
		}
		result.Notifications++

		if !emailEnabled || strings.TrimSpace(recipient.Email) == "" {
			continue
		}
		job := notification.EmailJob{
			Kind:       notification.KindNotificationBatch,
			BatchID:    batchID,
			UserID:     recipient.UserID,
			To:         recipient.Email,
			Subject:    copy.Subject,
			TaskID:     task.ID,
			BoardID:    task.BoardID,
			TaskTitle:  task.Title,
			Lines:      copy.Lines,
			EventCount: copy.EventCount,
		}
		if err := s.queue.Send(ctx, tx, "email_queue", job); err != nil {
			return result, err
		}
		result.Emails++
	}

	if err := markNotificationEventsBatched(ctx, tx, events, batchID); err != nil {
		return result, err
	}
	return result, tx.Commit(ctx)
}

// ClaimBatchEmail is the batch equivalent of ClaimEmail: one email_log row per
// (batch, recipient) and it returns the current status so retries are
// idempotent.
func (s *Store) ClaimBatchEmail(ctx context.Context, batchID, taskID, to, subject string) (string, bool, error) {
	var status string
	err := s.pool.QueryRow(ctx, `
		insert into taskflow.email_log (batch_id, task_id, to_email, subject, status)
		values ($1, nullif($2, '')::uuid, $3, $4, 'pending')
		on conflict (batch_id, to_email) where batch_id is not null
		do update set subject = taskflow.email_log.subject
		returning status
	`, batchID, taskID, to, subject).Scan(&status)
	if err != nil {
		return "", false, err
	}
	return status, status == "sent", nil
}

// MarkBatchEmail finishes a batched email_log row.
func (s *Store) MarkBatchEmail(ctx context.Context, batchID, to, status, providerID, errMessage string) error {
	_, err := s.pool.Exec(ctx, `
		update taskflow.email_log
		set status = $3, provider_id = nullif($4, ''), error = nullif($5, ''), updated_at = now()
		where batch_id = $1 and to_email = $2
	`, batchID, to, status, providerID, errMessage)
	return err
}

// lockPendingNotificationEvents locks at most limit of the oldest pending
// events for a task. A larger backlog drains over several ticks so one batch
// never exceeds the configured max event count.
func lockPendingNotificationEvents(ctx context.Context, tx pgx.Tx, taskID string, limit int) ([]notification.Event, error) {
	rows, err := tx.Query(ctx, `
		select id::text, board_id::text, task_id::text, actor_id::text, type, payload, occurred_at
		from taskflow.notification_events
		where task_id = $1 and batch_id is null
		order by occurred_at, id
		limit $2
		for update skip locked
	`, taskID, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	events := make([]notification.Event, 0, 8)
	for rows.Next() {
		var event notification.Event
		var raw []byte
		if err := rows.Scan(&event.ID, &event.BoardID, &event.TaskID, &event.ActorID, &event.Type, &raw, &event.OccurredAt); err != nil {
			return nil, err
		}
		event.Payload = map[string]any{}
		if len(raw) > 0 {
			_ = json.Unmarshal(raw, &event.Payload)
		}
		events = append(events, event)
	}
	return events, rows.Err()
}

func notificationTaskAndBoard(ctx context.Context, tx pgx.Tx, taskID string) (notificationTask, string, error) {
	var task notificationTask
	var boardName string
	err := tx.QueryRow(ctx, `
		select t.id::text, t.board_id::text, t.title, b.name, b.kind
		from taskflow.tasks t
		join taskflow.boards b on b.id = t.board_id
		where t.id = $1 and t.deleted_at is null
	`, taskID).Scan(&task.ID, &task.BoardID, &task.Title, &boardName, &task.Kind)
	if err != nil {
		return notificationTask{}, "", err
	}
	return task, boardName, nil
}

func notificationDirectory(ctx context.Context, tx pgx.Tx, boardID, taskID string) (notification.Directory, error) {
	rows, err := tx.Query(ctx, `
		select p.user_id::text, coalesce(p.email, ''), coalesce(p.name, ''), coalesce(p.avatar_url, ''),
			wm.role, wm.is_active,
			exists (
				select 1 from taskflow.board_members bm
				where bm.board_id = $1 and bm.user_id = p.user_id
			)
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		order by p.name, p.email
	`, boardID)
	if err != nil {
		return notification.Directory{}, err
	}
	defer rows.Close()

	directory := notification.Directory{People: make([]notification.Person, 0, 16)}
	for rows.Next() {
		var person notification.Person
		if err := rows.Scan(
			&person.UserID, &person.Email, &person.Name, &person.AvatarURL,
			&person.Role, &person.IsActive, &person.BoardMember,
		); err != nil {
			return notification.Directory{}, err
		}
		directory.People = append(directory.People, person)
	}
	if err := rows.Err(); err != nil {
		return notification.Directory{}, err
	}

	if directory.AssigneeIDs, err = notificationUserIDs(ctx, tx,
		`select user_id::text from taskflow.task_assignees where task_id = $1`, taskID); err != nil {
		return notification.Directory{}, err
	}
	if directory.WatcherIDs, err = notificationUserIDs(ctx, tx,
		`select user_id::text from taskflow.task_watchers where task_id = $1`, taskID); err != nil {
		return notification.Directory{}, err
	}
	return directory, nil
}

func notificationUserIDs(ctx context.Context, tx pgx.Tx, query, taskID string) ([]string, error) {
	rows, err := tx.Query(ctx, query, taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := make([]string, 0, 4)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

// attachParentAuthors resolves the author of the parent comment for reply
// events so the parent author becomes a recipient without widening the stored
// comment payload.
func attachParentAuthors(ctx context.Context, tx pgx.Tx, events []notification.Event) error {
	parentIDs := make([]string, 0)
	for _, event := range events {
		if event.Type != notification.EventCommentAdded {
			continue
		}
		if parentID := notification.PayloadString(event.Payload, "parentId"); parentID != "" {
			parentIDs = append(parentIDs, parentID)
		}
	}
	if len(parentIDs) == 0 {
		return nil
	}

	rows, err := tx.Query(ctx, `
		select id::text, author_id::text from taskflow.comments where id = any($1::uuid[])
	`, parentIDs)
	if err != nil {
		return err
	}
	defer rows.Close()

	authors := make(map[string]string, len(parentIDs))
	for rows.Next() {
		var commentID, authorID string
		if err := rows.Scan(&commentID, &authorID); err != nil {
			return err
		}
		authors[commentID] = authorID
	}
	if err := rows.Err(); err != nil {
		return err
	}

	for index := range events {
		if events[index].Type != notification.EventCommentAdded {
			continue
		}
		parentID := notification.PayloadString(events[index].Payload, "parentId")
		events[index].ParentAuthorID = authors[parentID]
	}
	return nil
}

func markNotificationEventsBatched(ctx context.Context, tx pgx.Tx, events []notification.Event, batchID string) error {
	ids := make([]string, len(events))
	for index := range events {
		ids[index] = events[index].ID
	}
	_, err := tx.Exec(ctx, `
		update taskflow.notification_events set batch_id = $2
		where id = any($1::uuid[]) and batch_id is null
	`, ids, batchID)
	return err
}

func notificationPeopleNames(directory notification.Directory) (map[string]string, map[string]string) {
	names := make(map[string]string, len(directory.People))
	avatars := make(map[string]string, len(directory.People))
	for _, person := range directory.People {
		name := strings.TrimSpace(person.Name)
		if name == "" {
			name = workspaceName(person.Email)
		}
		names[person.UserID] = name
		avatars[person.UserID] = person.AvatarURL
	}
	return names, avatars
}

// notifyBoardMemberAdded writes the direct board-invitation notification and
// its email job inside the caller's transaction. It runs only for a genuinely
// new board membership and skips the same cases the batch flush skips: a
// self-add, an inactive or non-workspace user, and personal boards. The
// notification is created immediately rather than through notification_events
// because task_id is null and there is no task to batch on.
func (s *Store) notifyBoardMemberAdded(ctx context.Context, tx pgx.Tx, boardID, userID, actorID string) error {
	if boardID == "" || userID == "" || actorID == "" || userID == actorID {
		return nil
	}
	var (
		boardName, boardKind    string
		workspaceMember, active bool
		toEmail, actorName      string
		actorAvatarURL          string
	)
	err := tx.QueryRow(ctx, `
		select b.name, b.kind,
			(wm.user_id is not null), coalesce(wm.is_active, false),
			coalesce(p.email, ''),
			coalesce(ap.name, ''), coalesce(ap.avatar_url, '')
		from taskflow.boards b
		left join taskflow.workspace_members wm on wm.user_id = $2
		left join taskflow.profiles p on p.user_id = $2
		left join taskflow.profiles ap on ap.user_id = $3
		where b.id = $1
	`, boardID, userID, actorID).Scan(
		&boardName, &boardKind, &workspaceMember, &active, &toEmail, &actorName, &actorAvatarURL,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("load board invitation context: %w", err)
	}
	if !workspaceMember || !active || boardKind == permissions.BoardKindPersonal {
		return nil
	}

	invite := notification.ComposeBoardInvite(boardName, actorName)
	payload, err := json.Marshal(invite.Payload(boardID, actorAvatarURL))
	if err != nil {
		return err
	}
	var batchID string
	if err := tx.QueryRow(ctx, `
		insert into taskflow.notifications
			(user_id, task_id, event_id, kind, title, body, batch_id, board_id, actor_id, kinds, payload)
		values ($1, null, null, $2, $3, $4, gen_random_uuid(), $5, $6, $7::text[], $8::jsonb)
		returning batch_id::text
	`, userID, notification.KindBoardMemberAdded, invite.BoardName, invite.Body,
		boardID, actorID, notification.BoardInviteKinds(), string(payload)).Scan(&batchID); err != nil {
		return fmt.Errorf("create board invitation notification: %w", err)
	}

	toEmail = strings.TrimSpace(toEmail)
	if toEmail == "" {
		return nil
	}
	job := notification.EmailJob{
		Kind:       notification.KindNotificationBatch,
		BatchID:    batchID,
		UserID:     userID,
		To:         toEmail,
		Subject:    invite.Subject,
		BoardID:    boardID,
		Lines:      invite.Lines,
		EventCount: 1,
	}
	return s.queue.Send(ctx, tx, "email_queue", job)
}

func notificationPayload(taskTitle, boardName, actorName, actorAvatarURL string, lines []string, eventCount int) map[string]any {
	payload := map[string]any{
		"taskTitle":      taskTitle,
		"boardName":      boardName,
		"actorName":      actorName,
		"actorAvatarUrl": nil,
		"lines":          lines,
		"eventCount":     eventCount,
	}
	if avatar := strings.TrimSpace(actorAvatarURL); avatar != "" {
		payload["actorAvatarUrl"] = avatar
	}
	return payload
}
