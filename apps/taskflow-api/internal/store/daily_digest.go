package store

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

// Daily digest email_status values stored in taskflow.daily_digests.
const (
	DigestEmailPending = "pending"
	DigestEmailSent    = "sent"
	DigestEmailFailed  = "failed"
	DigestEmailSkipped = "skipped"
)

// ErrDigestUserNotFound is returned when a digest recipient is missing or
// inactive. The all-users pass only reads active members, so this only fires
// for an explicit per-user run.
var ErrDigestUserNotFound = errors.New("digest user not found or inactive")

// DigestUser is one active workspace member who can receive a daily digest.
type DigestUser struct {
	UserID string
	Email  string
	Name   string
}

// ActiveDigestUsers lists every active workspace member with a profile, in
// stable name/email order. Inactive members and users without a profile are
// skipped.
func (s *Store) ActiveDigestUsers(ctx context.Context) ([]DigestUser, error) {
	rows, err := s.pool.Query(ctx, `
		select wm.user_id::text, coalesce(p.email, ''), coalesce(p.name, '')
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.is_active
		order by p.name, p.email, wm.user_id
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]DigestUser, 0, 16)
	for rows.Next() {
		var user DigestUser
		if err := rows.Scan(&user.UserID, &user.Email, &user.Name); err != nil {
			return nil, err
		}
		users = append(users, user)
	}
	return users, rows.Err()
}

// DigestUserByID loads one active workspace member for a single-user digest.
func (s *Store) DigestUserByID(ctx context.Context, userID string) (DigestUser, error) {
	var user DigestUser
	err := s.pool.QueryRow(ctx, `
		select wm.user_id::text, coalesce(p.email, ''), coalesce(p.name, '')
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.user_id = $1 and wm.is_active
	`, userID).Scan(&user.UserID, &user.Email, &user.Name)
	if errors.Is(err, pgx.ErrNoRows) {
		return DigestUser{}, ErrDigestUserNotFound
	}
	return user, err
}

// ClaimDailyDigest reserves (user, digest date) before any digest is built or
// sent. The primary key plus insert-on-conflict makes repeated ticks, restarts,
// and concurrent instances skip an already-claimed day. It reports whether the
// caller owns the claim.
func (s *Store) ClaimDailyDigest(ctx context.Context, userID, digestDate string) (bool, error) {
	tag, err := s.pool.Exec(ctx, `
		insert into taskflow.daily_digests (user_id, digest_date, email_status)
		values ($1, $2::date, 'pending')
		on conflict (user_id, digest_date) do nothing
	`, userID, digestDate)
	if err != nil {
		return false, err
	}
	return tag.RowsAffected() == 1, nil
}

// ReleaseDailyDigest drops a claim that never produced a notification or
// email, so a transient pre-send failure can be retried. It refuses to remove
// a row that already links a notification.
func (s *Store) ReleaseDailyDigest(ctx context.Context, userID, digestDate string) error {
	_, err := s.pool.Exec(ctx, `
		delete from taskflow.daily_digests
		where user_id = $1 and digest_date = $2::date and notification_id is null
	`, userID, digestDate)
	return err
}

// LoadDigestReminders returns incomplete, non-deleted tasks due on or before
// throughDate where the user is an assignee, or the creator when the task has
// no assignees. due_at is a date column; to_char and the date parameter keep
// the comparison date-only. Ordering is due date, board, title.
func (s *Store) LoadDigestReminders(ctx context.Context, userID, throughDate string) ([]notification.Reminder, error) {
	rows, err := s.pool.Query(ctx, `
		select t.id::text, t.title, coalesce(b.name, ''), to_char(t.due_at, 'YYYY-MM-DD')
		from taskflow.tasks t
		join taskflow.boards b on b.id = t.board_id
		where t.deleted_at is null
		  and t.status <> 'done'
		  and t.due_at is not null
		  and t.due_at <= $2::date
		  and (
		    exists (
		      select 1 from taskflow.task_assignees ta
		      where ta.task_id = t.id and ta.user_id = $1
		    )
		    or (
		      not exists (select 1 from taskflow.task_assignees ta where ta.task_id = t.id)
		      and t.created_by = $1
		    )
		  )
		order by t.due_at asc, b.name asc, t.title asc, t.id asc
	`, userID, throughDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	reminders := make([]notification.Reminder, 0, 8)
	for rows.Next() {
		var reminder notification.Reminder
		if err := rows.Scan(&reminder.TaskID, &reminder.TaskTitle, &reminder.BoardName, &reminder.DueDate); err != nil {
			return nil, err
		}
		reminders = append(reminders, reminder)
	}
	return reminders, rows.Err()
}

// LoadDigestUpdates reads the user's task-scoped notifications in the window
// (digest rows and rows without a task id excluded), then groups them by task.
func (s *Store) LoadDigestUpdates(ctx context.Context, userID string, since, until time.Time) ([]notification.Update, error) {
	rows, err := s.pool.Query(ctx, `
		select n.task_id::text,
		       coalesce(nullif(t.title, ''), nullif(n.payload ->> 'taskTitle', ''), ''),
		       coalesce(nullif(b.name, ''), nullif(n.payload ->> 'boardName', ''), ''),
		       coalesce(n.payload, '{}'::jsonb), n.body, n.created_at
		from taskflow.notifications n
		left join taskflow.tasks t on t.id = n.task_id
		left join taskflow.boards b on b.id = t.board_id
		where n.user_id = $1
		  and n.task_id is not null
		  and n.kind <> $2
		  and n.kind <> 'task.due_soon'
		  and n.created_at >= $3
		  and n.created_at <= $4
		order by n.created_at desc, n.id desc
	`, userID, notification.KindDailyDigest, since, until)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	rawRows := make([]digestUpdateRow, 0, 16)
	for rows.Next() {
		var (
			row     digestUpdateRow
			payload []byte
			body    string
		)
		if err := rows.Scan(&row.TaskID, &row.TaskTitle, &row.BoardName, &payload, &body, &row.CreatedAt); err != nil {
			return nil, err
		}
		row.Lines = digestNotificationLines(payload, body)
		rawRows = append(rawRows, row)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return groupDigestUpdates(rawRows), nil
}

// CreateDigestNotification writes the in-app digest row and links it to the
// claimed daily_digests row in one transaction, so a crash cannot leave an
// unlinked notification or a linked row without content.
func (s *Store) CreateDigestNotification(ctx context.Context, userID, digestDate string, digest notification.Digest) (string, error) {
	payload, err := json.Marshal(digest.Payload())
	if err != nil {
		return "", err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var notificationID string
	if err := tx.QueryRow(ctx, `
		insert into taskflow.notifications
			(user_id, task_id, event_id, kind, title, body, batch_id, board_id, actor_id, kinds, payload)
		values ($1, null, null, $2, $3, $4, null, null, null, $5::text[], $6::jsonb)
		returning id::text
	`, userID, notification.KindDailyDigest, digest.Title, digest.Body, digest.Kinds, string(payload)).Scan(&notificationID); err != nil {
		return "", err
	}
	tag, err := tx.Exec(ctx, `
		update taskflow.daily_digests
		set notification_id = $3, updated_at = now()
		where user_id = $1 and digest_date = $2::date
	`, userID, digestDate, notificationID)
	if err != nil {
		return "", err
	}
	if tag.RowsAffected() == 0 {
		return "", fmt.Errorf("daily digest claim for %s on %s not found", userID, digestDate)
	}
	if err := tx.Commit(ctx); err != nil {
		return "", err
	}
	return notificationID, nil
}

// MarkDailyDigestEmail records the email outcome (sent, failed, skipped) and
// provider metadata on the claimed digest row.
func (s *Store) MarkDailyDigestEmail(ctx context.Context, userID, digestDate, status, providerID, errMessage string) error {
	_, err := s.pool.Exec(ctx, `
		update taskflow.daily_digests
		set email_status = $3,
		    email_provider_id = nullif($4, ''),
		    email_error = nullif($5, ''),
		    updated_at = now()
		where user_id = $1 and digest_date = $2::date
	`, userID, digestDate, status, providerID, errMessage)
	return err
}

// digestUpdateRow is one task-scoped notification read for the digest feed.
type digestUpdateRow struct {
	TaskID    string
	TaskTitle string
	BoardName string
	Lines     []string
	CreatedAt time.Time
}

// digestNotificationLines prefers payload.lines and falls back to the body
// split on newlines. Whitespace-only entries are dropped so empty lines never
// reach the digest.
func digestNotificationLines(payload []byte, body string) []string {
	if len(payload) > 0 {
		var parsed struct {
			Lines []string `json:"lines"`
		}
		if err := json.Unmarshal(payload, &parsed); err == nil {
			if lines := cleanDigestLines(parsed.Lines); len(lines) > 0 {
				return lines
			}
		}
	}
	return cleanDigestLines(strings.Split(body, "\n"))
}

func cleanDigestLines(lines []string) []string {
	out := make([]string, 0, len(lines))
	for _, line := range lines {
		if trimmed := strings.TrimSpace(line); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	return out
}

// groupDigestUpdates merges notification rows into one Update per task. Rows
// arrive newest first, so a task's first-seen position and its lines are
// newest-first; identical lines are collapsed. Rows without a task id or any
// content are ignored.
func groupDigestUpdates(rows []digestUpdateRow) []notification.Update {
	order := make([]string, 0, len(rows))
	byTask := make(map[string]*notification.Update, len(rows))
	seen := make(map[string]map[string]bool, len(rows))
	for _, row := range rows {
		if row.TaskID == "" || len(row.Lines) == 0 {
			continue
		}
		update := byTask[row.TaskID]
		if update == nil {
			update = &notification.Update{TaskID: row.TaskID}
			byTask[row.TaskID] = update
			seen[row.TaskID] = make(map[string]bool, len(row.Lines))
			order = append(order, row.TaskID)
		}
		if update.TaskTitle == "" {
			update.TaskTitle = row.TaskTitle
		}
		if update.BoardName == "" {
			update.BoardName = row.BoardName
		}
		if row.CreatedAt.After(update.LatestAt) {
			update.LatestAt = row.CreatedAt
		}
		for _, line := range row.Lines {
			if seen[row.TaskID][line] {
				continue
			}
			seen[row.TaskID][line] = true
			update.Lines = append(update.Lines, line)
		}
	}
	updates := make([]notification.Update, 0, len(order))
	for _, taskID := range order {
		updates = append(updates, *byTask[taskID])
	}
	return updates
}
