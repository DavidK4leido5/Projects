package store

import (
	"context"
	"encoding/json"
	"errors"
	"strings"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
)

// maxMentionCommentRunes matches the API comment limit (20,000 bytes), so the
// direct email carries the full comment rather than a truncated copy.
const maxMentionCommentRunes = 20000

// commentMentionDelivery is one direct mention delivery pass. A new comment
// uses the comment ID as BatchID so a replayed write is idempotent; an edit
// uses a fresh UUID. MentionIDs are canonical, validated, deduplicated, and
// exclude the actor.
type commentMentionDelivery struct {
	TaskID       string
	BoardID      string
	ActorID      string
	PlainText    string
	MentionIDs   []string
	BatchID      string
	EmailEnabled bool
}

// resolveCommentMentions parses and validates mention IDs with the rules
// comment writes have always used: valid UUIDs of active board members (or
// active workspace admins), deduplicated, with the actor excluded.
func activeBoardMemberIDs(ctx context.Context, tx pgx.Tx, boardID string) ([]string, error) {
	rows, err := tx.Query(ctx, `
		select bm.user_id::text
		from taskflow.board_members bm
		join taskflow.workspace_members wm on wm.user_id = bm.user_id
		where bm.board_id = $1 and wm.is_active
		order by bm.user_id
	`, boardID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	ids := make([]string, 0)
	for rows.Next() {
		var id string
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

func resolveCommentMentions(
	ctx context.Context,
	tx pgx.Tx,
	boardID, actorID string,
	rawIDs []string,
	existingMentions []string,
	everyone bool,
) ([]uuid.UUID, []string, error) {
	if everyone {
		memberIDs, err := activeBoardMemberIDs(ctx, tx, boardID)
		if err != nil {
			return nil, nil, err
		}
		rawIDs = append(append([]string{}, rawIDs...), memberIDs...)
	}
	mentionUUIDs := make([]uuid.UUID, 0, len(rawIDs))
	mentionStrings := make([]string, 0, len(rawIDs))
	seen := make(map[string]bool, len(rawIDs))
	existing := make(map[string]bool, len(existingMentions))
	for _, id := range existingMentions {
		if id = strings.TrimSpace(id); id != "" {
			existing[id] = true
		}
	}
	for _, raw := range rawIDs {
		id, err := uuid.Parse(strings.TrimSpace(raw))
		if err != nil {
			return nil, nil, ErrInvalidComment
		}
		canonical := id.String()
		if strings.EqualFold(canonical, strings.TrimSpace(actorID)) || seen[canonical] {
			continue
		}
		// A mention already present on the comment may refer to someone who has
		// since left the board or was deactivated. Preserve it so editing older
		// text does not fail, but validate every newly added mention strictly.
		if !existing[canonical] {
			ok, err := boardUserExists(ctx, tx, boardID, canonical)
			if err != nil {
				return nil, nil, err
			}
			if !ok {
				return nil, nil, ErrInvalidComment
			}
		}
		seen[canonical] = true
		mentionUUIDs = append(mentionUUIDs, id)
		mentionStrings = append(mentionStrings, canonical)
	}
	return mentionUUIDs, mentionStrings, nil
}

// mergeMentionIDs returns previous followed by newly added IDs, preserving
// first-appearance order and deduplicating.
func mergeMentionIDs(previous, added []string) []string {
	merged := make([]string, 0, len(previous)+len(added))
	seen := make(map[string]bool, len(previous)+len(added))
	for _, id := range append(append([]string{}, previous...), added...) {
		if id = strings.TrimSpace(id); id == "" || seen[id] {
			continue
		}
		seen[id] = true
		merged = append(merged, id)
	}
	return merged
}

// mergePendingCommentMentionPayload adds newly direct-notified mentions to the
// comment's still-pending notification event. Without this, a mention added by
// an edit before the batch flush could also reach the user through the watcher,
// assignee, or parent-author branch for the original comment.
func (s *Store) mergePendingCommentMentionPayload(ctx context.Context, tx pgx.Tx, taskID, commentID string, added []string) error {
	if len(added) == 0 {
		return nil
	}
	var eventID string
	var raw []byte
	err := tx.QueryRow(ctx, `
		select id::text, payload
		from taskflow.notification_events
		where task_id = $1
		  and type = $2
		  and batch_id is null
		  and payload->>'commentId' = $3
		for update
	`, taskID, notification.EventCommentAdded, commentID).Scan(&eventID, &raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	payload := map[string]any{}
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &payload); err != nil {
			return err
		}
	}
	payload["mentionIds"] = mergeMentionIDs(notification.MentionIDs(payload), added)
	payload[notification.PayloadMentionsHandled] = true
	encoded, err := json.Marshal(payload)
	if err != nil {
		return err
	}
	_, err = tx.Exec(ctx, `
		update taskflow.notification_events set payload = $2::jsonb where id = $1
	`, eventID, string(encoded))
	return err
}

// splitMentionIDs reads the comma-joined comments.mentions list used by Thread.
func splitMentionIDs(csv string) []string {
	if strings.TrimSpace(csv) == "" {
		return nil
	}
	return strings.Split(csv, ",")
}

// newlyMentionedIDs returns the IDs in current that were absent from previous,
// in current order. Removed mentions are not returned.
func newlyMentionedIDs(current, previous []string) []string {
	if len(current) == 0 {
		return nil
	}
	seen := make(map[string]bool, len(previous)+len(current))
	for _, id := range previous {
		if id = strings.TrimSpace(id); id != "" {
			seen[id] = true
		}
	}
	added := make([]string, 0, len(current))
	for _, id := range current {
		if seen[id] {
			continue
		}
		seen[id] = true
		added = append(added, id)
	}
	return added
}

// capMentionCommentText trims outer whitespace and caps the text at limit
// runes, appending an ellipsis when it had to cut. Line breaks inside the
// comment are preserved.
func capMentionCommentText(text string, limit int) string {
	comment := strings.TrimSpace(text)
	if limit <= 0 {
		return comment
	}
	runes := []rune(comment)
	if len(runes) <= limit {
		return comment
	}
	if limit <= 3 {
		return string(runes[:limit])
	}
	return strings.TrimSpace(string(runes[:limit-3])) + "..."
}

// deliverCommentMentions writes the immediate in-app notification and enqueues
// the direct mention email for each mentioned user, inside the caller's
// transaction. It loads the task, board, and actor copy and revalidates every
// recipient (active, board member or active workspace admin, never the actor)
// so a stale or forged mention cannot leak across boards.
func (s *Store) deliverCommentMentions(ctx context.Context, tx pgx.Tx, input commentMentionDelivery) error {
	if len(input.MentionIDs) == 0 {
		return nil
	}
	var (
		taskTitle, boardName, boardKind    string
		actorName, actorEmail, actorAvatar string
	)
	err := tx.QueryRow(ctx, `
		select t.title, b.name, b.kind,
			coalesce(ap.name, ''), coalesce(ap.email, ''), coalesce(ap.avatar_url, '')
		from taskflow.tasks t
		join taskflow.boards b on b.id = t.board_id
		left join taskflow.profiles ap on ap.user_id = $2
		where t.id = $1 and t.board_id = $3 and t.deleted_at is null
	`, input.TaskID, input.ActorID, input.BoardID).Scan(
		&taskTitle, &boardName, &boardKind, &actorName, &actorEmail, &actorAvatar,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return nil
	}
	if err != nil {
		return err
	}
	if boardKind == permissions.BoardKindPersonal {
		return nil
	}
	if strings.TrimSpace(actorName) == "" && strings.TrimSpace(actorEmail) != "" {
		actorName = workspaceName(actorEmail)
	}

	lines := []string{
		"mentioned you in a comment",
		"commented: " + notification.Excerpt(input.PlainText, 140),
	}
	payload, err := json.Marshal(notificationPayload(taskTitle, boardName, actorName, actorAvatar, lines, 1))
	if err != nil {
		return err
	}
	kinds := []string{notification.KindMention, notification.KindComment}
	commentText := capMentionCommentText(input.PlainText, maxMentionCommentRunes)

	for _, mentionID := range input.MentionIDs {
		if mentionID == "" || strings.EqualFold(mentionID, input.ActorID) {
			continue
		}
		var (
			toEmail     string
			active      bool
			role        string
			boardMember bool
		)
		err := tx.QueryRow(ctx, `
			select coalesce(p.email, ''), wm.is_active, wm.role,
				exists (
					select 1 from taskflow.board_members bm
					where bm.board_id = $2 and bm.user_id = wm.user_id
				)
			from taskflow.profiles p
			join taskflow.workspace_members wm on wm.user_id = p.user_id
			where p.user_id = $1
		`, mentionID, input.BoardID).Scan(&toEmail, &active, &role, &boardMember)
		if errors.Is(err, pgx.ErrNoRows) {
			continue
		}
		if err != nil {
			return err
		}
		if !active || (!boardMember && role != permissions.RoleAdmin) {
			continue
		}
		if _, err := tx.Exec(ctx, `
			insert into taskflow.notifications
				(user_id, task_id, event_id, kind, title, body, batch_id, board_id, actor_id, kinds, payload)
			values ($1, $2, null, $3, $4, $5, $6, $7, $8, $9::text[], $10::jsonb)
			on conflict (batch_id, user_id) where batch_id is not null do nothing
		`, mentionID, input.TaskID, notification.KindMention, taskTitle, strings.Join(lines, "\n"),
			input.BatchID, input.BoardID, input.ActorID, kinds, string(payload)); err != nil {
			return err
		}
		if !input.EmailEnabled || strings.TrimSpace(toEmail) == "" || strings.TrimSpace(commentText) == "" {
			continue
		}
		job := notification.EmailJob{
			Kind:        notification.KindCommentMention,
			BatchID:     input.BatchID,
			UserID:      mentionID,
			To:          strings.TrimSpace(toEmail),
			Subject:     notification.MentionSubject(actorName, taskTitle),
			TaskID:      input.TaskID,
			BoardID:     input.BoardID,
			TaskTitle:   taskTitle,
			Lines:       lines,
			EventCount:  1,
			ActorName:   actorName,
			BoardName:   boardName,
			CommentText: commentText,
		}
		if err := s.queue.Send(ctx, tx, "email_queue", job); err != nil {
			return err
		}
	}
	return nil
}
