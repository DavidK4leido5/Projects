package store

import (
	"context"
	"encoding/json"
	"errors"
	"path"
	"strings"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

var (
	ErrInvalidComment     = errors.New("invalid comment")
	ErrInvalidParent      = errors.New("replies must be one level deep")
	ErrInvalidAttachment  = errors.New("invalid attachment")
	ErrInvalidReadComment = errors.New("comment is not available on this task")
)

type CommentAttachmentInput struct {
	StoragePath string
	FileName    string
	MimeType    string
	SizeBytes   int64
	Width       *int
	Height      *int
	DurationSec *float64
}

type CreateCommentInput struct {
	TaskID                   string
	AuthorID                 string
	AuthorEmail              string
	Kind                     string
	Title                    string
	BodyHTML                 string
	PlainText                string
	ParentID                 *string
	AssigneeID               *string
	MentionIDs               []string
	MentionEveryone          bool
	NotificationEmailEnabled bool
	Attachments              []CommentAttachmentInput
}

type UpdateCommentInput struct {
	BodyHTML                 *string
	PlainText                *string
	MentionIDs               []string
	MentionEveryone          bool
	NotificationEmailEnabled bool
	Resolved                 *bool
	AssigneeSet              bool
	AssigneeID               *string
	Pinned                   *bool
}

type TaskReadState struct {
	LastReadAt  *time.Time
	LastReadSeq int64
}

// TaskReadState returns the reader's last read timestamp and cursor. A missing
// row reads as no timestamp and a zero cursor.
func (s *Store) TaskReadState(ctx context.Context, userID, taskID string) (TaskReadState, error) {
	var state TaskReadState
	err := s.pool.QueryRow(ctx, `
		select last_read_at, last_read_seq from taskflow.comment_reads
		where user_id = $1 and task_id = $2
	`, userID, taskID).Scan(&state.LastReadAt, &state.LastReadSeq)
	if errors.Is(err, pgx.ErrNoRows) {
		return TaskReadState{}, nil
	}
	return state, err
}

// MarkTaskRead advances the reader's cursor for taskID and returns the stored
// state. An empty lastCommentID targets the latest comment in the task; an
// explicit ID must name a non-deleted comment on the same task. The cursor
// only ever moves forward, while last_read_at always records this read.
func (s *Store) MarkTaskRead(ctx context.Context, userID, taskID, lastCommentID string) (TaskReadState, error) {
	targetSeq, err := s.readTargetSeq(ctx, taskID, lastCommentID)
	if err != nil {
		return TaskReadState{}, err
	}

	var state TaskReadState
	err = s.pool.QueryRow(ctx, `
		insert into taskflow.comment_reads (user_id, task_id, last_read_at, last_read_seq)
		values ($1, $2, now(), $3)
		on conflict (user_id, task_id) do update
			set last_read_at = now(),
				last_read_seq = greatest(comment_reads.last_read_seq, excluded.last_read_seq)
		returning last_read_at, last_read_seq
	`, userID, taskID, targetSeq).Scan(&state.LastReadAt, &state.LastReadSeq)
	return state, err
}

func (s *Store) readTargetSeq(ctx context.Context, taskID, lastCommentID string) (int64, error) {
	if lastCommentID == "" {
		var seq int64
		err := s.pool.QueryRow(ctx, `
			select coalesce(max(seq), 0) from taskflow.comments where task_id = $1
		`, taskID).Scan(&seq)
		return seq, err
	}

	commentID, err := uuid.Parse(lastCommentID)
	if err != nil {
		return 0, ErrInvalidReadComment
	}
	var seq int64
	err = s.pool.QueryRow(ctx, `
		select seq from taskflow.comments
		where id = $1 and task_id = $2 and deleted_at is null
	`, commentID.String(), taskID).Scan(&seq)
	if errors.Is(err, pgx.ErrNoRows) {
		return 0, ErrInvalidReadComment
	}
	return seq, err
}

func (s *Store) Thread(ctx context.Context, taskID, userID string) (model.CommentThread, error) {
	profiles, err := s.WorkspaceMembers(ctx)
	if err != nil {
		return model.CommentThread{}, err
	}
	users := make(map[string]model.CommentUser, len(profiles))
	for _, profile := range profiles {
		users[profile.ID] = model.CommentUser{
			ID: profile.ID, Email: profile.Email, Name: profile.Name, AvatarURL: profile.AvatarURL,
		}
	}

	rows, err := s.pool.Query(ctx, `
		select c.id::text, c.task_id::text, c.seq, c.parent_id::text, c.kind, c.title,
			c.body_html, c.plain_text, c.author_id::text, coalesce(ap.name, ''),
			c.author_email, ap.avatar_url, coalesce(array_to_string(c.mentions, ','), ''),
			c.resolved, coalesce(rp.name, ''), c.resolved_at, c.pinned,
			c.edited_at, c.deleted_at, c.created_at, c.updated_at,
			c.assignee_id::text, coalesce(asp.name, ''), asp.email, asp.avatar_url
		from taskflow.comments c
		left join taskflow.profiles ap on ap.user_id = c.author_id
		left join taskflow.profiles rp on rp.user_id = c.resolved_by
		left join taskflow.profiles asp on asp.user_id = c.assignee_id
		where c.task_id = $1
		order by c.seq asc
	`, taskID)
	if err != nil {
		return model.CommentThread{}, err
	}
	defer rows.Close()

	comments := make([]model.TaskComment, 0)
	byID := map[string]*model.TaskComment{}
	for rows.Next() {
		var comment model.TaskComment
		var mentionIDs string
		var resolvedByName string
		var assigneeID *string
		var assigneeName string
		var assigneeEmail *string
		var assigneeAvatar *string
		if err := rows.Scan(
			&comment.ID, &comment.TaskID, &comment.Seq, &comment.ParentID, &comment.Kind, &comment.Title,
			&comment.BodyHTML, &comment.PlainText, &comment.AuthorID, &comment.AuthorName,
			&comment.AuthorEmail, &comment.AuthorAvatarURL, &mentionIDs,
			&comment.Resolved, &resolvedByName, &comment.ResolvedAt, &comment.Pinned,
			&comment.EditedAt, &comment.DeletedAt, &comment.CreatedAt, &comment.UpdatedAt,
			&assigneeID, &assigneeName, &assigneeEmail, &assigneeAvatar,
		); err != nil {
			return model.CommentThread{}, err
		}
		if comment.AuthorName == "" {
			comment.AuthorName = workspaceName(comment.AuthorEmail)
		}
		comment.Mentions = make([]model.CommentUser, 0)
		for _, id := range strings.Split(mentionIDs, ",") {
			if id == "" {
				continue
			}
			if user, ok := users[id]; ok {
				comment.Mentions = append(comment.Mentions, user)
			}
		}
		comment.Attachments = make([]model.Attachment, 0)
		comment.Replies = make([]model.TaskComment, 0)
		if resolvedByName != "" {
			comment.ResolvedByName = &resolvedByName
		}
		if assigneeID != nil {
			email := ""
			if assigneeEmail != nil {
				email = *assigneeEmail
			}
			if assigneeName == "" {
				assigneeName = workspaceName(email)
			}
			comment.Assignee = &model.CommentUser{
				ID: *assigneeID, Email: email, Name: assigneeName, AvatarURL: assigneeAvatar,
			}
		}
		comments = append(comments, comment)
	}
	if err := rows.Err(); err != nil {
		return model.CommentThread{}, err
	}
	for i := range comments {
		byID[comments[i].ID] = &comments[i]
	}

	attachments, err := s.commentAttachments(ctx, taskID)
	if err != nil {
		return model.CommentThread{}, err
	}
	for i := range comments {
		if list, ok := attachments[comments[i].ID]; ok {
			comments[i].Attachments = list
		}
	}

	topLevel := make([]model.TaskComment, 0)
	for i := range comments {
		comment := comments[i]
		if comment.ParentID == nil {
			topLevel = append(topLevel, comment)
			continue
		}
		if parent, ok := byID[*comment.ParentID]; ok && parent.ParentID == nil {
			parent.Replies = append(parent.Replies, comment)
		}
	}
	// Re-attach replies after copying top-level values so pointers are not stale.
	for i := range topLevel {
		if original, ok := byID[topLevel[i].ID]; ok {
			topLevel[i].Replies = original.Replies
		}
	}
	filtered := topLevel[:0]
	for _, comment := range topLevel {
		if comment.DeletedAt != nil && len(comment.Replies) == 0 {
			continue
		}
		filtered = append(filtered, comment)
	}
	topLevel = filtered

	activity, err := s.taskActivity(ctx, taskID)
	if err != nil {
		return model.CommentThread{}, err
	}
	watchers, watching, err := s.watchersForTask(ctx, taskID, userID)
	if err != nil {
		return model.CommentThread{}, err
	}
	read, err := s.TaskReadState(ctx, userID, taskID)
	if err != nil {
		return model.CommentThread{}, err
	}

	return model.CommentThread{
		Comments: topLevel, Activity: activity, Watchers: watchers,
		Watching: watching, LastReadAt: read.LastReadAt, LastReadSeq: read.LastReadSeq,
	}, nil
}

func (s *Store) commentAttachments(ctx context.Context, taskID string) (map[string][]model.Attachment, error) {
	rows, err := s.pool.Query(ctx, `
		select a.id::text, a.task_id::text, a.comment_id::text, a.file_name,
			a.mime_type, a.size_bytes, a.storage_path, a.width, a.height,
			a.duration_sec, a.uploaded_by::text, coalesce(p.name, ''),
			p.email, a.created_at
		from taskflow.attachments a
		left join taskflow.profiles p on p.user_id = a.uploaded_by
		where a.task_id = $1 and a.comment_id is not null and a.deleted_at is null
		order by a.created_at asc
	`, taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	result := map[string][]model.Attachment{}
	for rows.Next() {
		var attachment model.Attachment
		var uploadedEmail string
		if err := rows.Scan(
			&attachment.ID, &attachment.TaskID, &attachment.CommentID, &attachment.FileName,
			&attachment.MimeType, &attachment.SizeBytes, &attachment.StoragePath,
			&attachment.Width, &attachment.Height, &attachment.DurationSec,
			&attachment.UploadedBy, &attachment.UploadedByName, &uploadedEmail,
			&attachment.CreatedAt,
		); err != nil {
			return nil, err
		}
		if attachment.UploadedByName == "" {
			attachment.UploadedByName = workspaceName(uploadedEmail)
		}
		if attachment.CommentID != nil {
			result[*attachment.CommentID] = append(result[*attachment.CommentID], attachment)
		}
	}
	return result, rows.Err()
}

func (s *Store) taskActivity(ctx context.Context, taskID string) ([]model.TaskActivity, error) {
	rows, err := s.pool.Query(ctx, `
		select a.id::text, a.task_id::text, a.actor_id::text,
			coalesce(p.name, ''), a.actor_email, a.type, a.text, a.payload, a.created_at
		from taskflow.task_activity a
		left join taskflow.profiles p on p.user_id = a.actor_id
		where a.task_id = $1
		order by a.created_at asc, a.id asc
	`, taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	activity := make([]model.TaskActivity, 0)
	for rows.Next() {
		var item model.TaskActivity
		var payload []byte
		if err := rows.Scan(
			&item.ID, &item.TaskID, &item.ActorID, &item.ActorName,
			&item.ActorEmail, &item.Type, &item.Text, &payload, &item.CreatedAt,
		); err != nil {
			return nil, err
		}
		if item.ActorName == "" {
			item.ActorName = workspaceName(item.ActorEmail)
		}
		item.Payload = map[string]any{}
		if len(payload) > 0 {
			_ = json.Unmarshal(payload, &item.Payload)
		}
		activity = append(activity, item)
	}
	return activity, rows.Err()
}

func (s *Store) watchersForTask(ctx context.Context, taskID, userID string) ([]model.Watcher, bool, error) {
	rows, err := s.pool.Query(ctx, `
		select w.user_id::text, p.email, p.name, p.avatar_url
		from taskflow.task_watchers w
		join taskflow.profiles p on p.user_id = w.user_id
		where w.task_id = $1
		order by p.name, p.email
	`, taskID)
	if err != nil {
		return nil, false, err
	}
	defer rows.Close()
	watchers := make([]model.Watcher, 0)
	watching := false
	for rows.Next() {
		var user model.Watcher
		if err := rows.Scan(&user.UserID, &user.Email, &user.Name, &user.AvatarURL); err != nil {
			return nil, false, err
		}
		if user.Name == "" {
			user.Name = workspaceName(user.Email)
		}
		if user.UserID == userID {
			watching = true
		}
		watchers = append(watchers, user)
	}
	return watchers, watching, rows.Err()
}

func (s *Store) Watchers(ctx context.Context, taskID string) ([]model.Watcher, error) {
	watchers, _, err := s.watchersForTask(ctx, taskID, "")
	return watchers, err
}

func (s *Store) WatchTask(ctx context.Context, taskID, userID string) error {
	_, err := s.pool.Exec(ctx, `
		insert into taskflow.task_watchers (task_id, user_id, auto_subscribed)
		values ($1, $2, false)
		on conflict (task_id, user_id) do update set auto_subscribed = false
	`, taskID, userID)
	return err
}

func (s *Store) UnwatchTask(ctx context.Context, taskID, userID string) error {
	_, err := s.pool.Exec(ctx, `
		delete from taskflow.task_watchers where task_id = $1 and user_id = $2
	`, taskID, userID)
	return err
}

func (s *Store) CreateThreadComment(ctx context.Context, input CreateCommentInput) (string, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return "", err
	}
	defer tx.Rollback(ctx)

	var boardID string
	if err := tx.QueryRow(ctx, `
		select board_id::text from taskflow.tasks where id = $1 and deleted_at is null
	`, input.TaskID).Scan(&boardID); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrNotFound
		}
		return "", err
	}

	if input.ParentID != nil {
		var parentTask string
		var parentParent *string
		err := tx.QueryRow(ctx, `
			select task_id::text, parent_id::text from taskflow.comments
			where id = $1 and deleted_at is null
		`, *input.ParentID).Scan(&parentTask, &parentParent)
		if errors.Is(err, pgx.ErrNoRows) {
			return "", ErrInvalidParent
		}
		if err != nil {
			return "", err
		}
		if parentTask != input.TaskID || parentParent != nil {
			return "", ErrInvalidParent
		}
	}

	if input.AssigneeID != nil {
		ok, err := boardUserExists(ctx, tx, boardID, *input.AssigneeID)
		if err != nil {
			return "", err
		}
		if !ok {
			return "", ErrInvalidComment
		}
	}
	mentionIDs, mentionStrings, err := resolveCommentMentions(ctx, tx, boardID, input.AuthorID, input.MentionIDs, nil, input.MentionEveryone)
	if err != nil {
		return "", err
	}

	for i := range input.Attachments {
		input.Attachments[i] = normalizeAttachment(input.Attachments[i])
		if err := ValidateAttachment(input.Attachments[i], boardID, input.TaskID); err != nil {
			return "", err
		}
	}

	if input.Kind == "" {
		input.Kind = "comment"
	}
	if input.Kind != "comment" && input.Kind != "post" {
		return "", ErrInvalidComment
	}

	var commentID string
	err = tx.QueryRow(ctx, `
		insert into taskflow.comments
			(task_id, author_id, author_email, body, parent_id, kind, title,
			 body_html, plain_text, mentions, assignee_id)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10::uuid[], $11)
		returning id::text
	`, input.TaskID, input.AuthorID, input.AuthorEmail, input.PlainText, input.ParentID,
		input.Kind, input.Title, input.BodyHTML, input.PlainText, mentionIDs, input.AssigneeID).Scan(&commentID)
	if err != nil {
		return "", err
	}

	for _, attachment := range input.Attachments {
		if _, err := tx.Exec(ctx, `
			insert into taskflow.attachments
				(board_id, task_id, comment_id, uploaded_by, uploaded_by_email,
				 storage_path, file_name, mime_type, size_bytes, width, height, duration_sec)
			values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
			on conflict (storage_path) do nothing
		`, boardID, input.TaskID, commentID, input.AuthorID, input.AuthorEmail,
			attachment.StoragePath, attachment.FileName, attachment.MimeType,
			attachment.SizeBytes, attachment.Width, attachment.Height, attachment.DurationSec); err != nil {
			return "", err
		}
	}

	watcherIDs := append([]string{input.AuthorID}, mentionStrings...)
	if input.AssigneeID != nil {
		watcherIDs = append(watcherIDs, *input.AssigneeID)
	}
	for _, watcherID := range watcherIDs {
		if _, err := tx.Exec(ctx, `
			insert into taskflow.task_watchers (task_id, user_id) values ($1, $2)
			on conflict do nothing
		`, input.TaskID, watcherID); err != nil {
			return "", err
		}
	}

	parentID := ""
	if input.ParentID != nil {
		parentID = *input.ParentID
	}
	// The comment event still exists for watchers, assignees, and the parent
	// author. mentionsHandled tells the batch flush that the mentioned users
	// already received their direct notification, so it must leave them out of
	// this event.
	payload := notification.CommentPayload(commentID, notification.Excerpt(input.PlainText, 140), mentionStrings, parentID)
	if len(mentionStrings) > 0 {
		payload[notification.PayloadMentionsHandled] = true
	}
	if err := s.addNotificationEvent(ctx, tx, boardID, input.TaskID, input.AuthorID,
		notification.EventCommentAdded, payload); err != nil {
		return "", err
	}

	// The new comment's ID doubles as the direct-delivery batch ID, so a replay
	// of this write is idempotent.
	if err := s.deliverCommentMentions(ctx, tx, commentMentionDelivery{
		TaskID: input.TaskID, BoardID: boardID, ActorID: input.AuthorID,
		PlainText: input.PlainText, MentionIDs: mentionStrings, BatchID: commentID,
		EmailEnabled: input.NotificationEmailEnabled,
	}); err != nil {
		return "", err
	}

	return commentID, tx.Commit(ctx)
}

func boardUserExists(ctx context.Context, tx pgx.Tx, boardID, userID string) (bool, error) {
	var exists bool
	err := tx.QueryRow(ctx, `
		select exists (
			select 1 from taskflow.board_members bm
			join taskflow.workspace_members wm on wm.user_id = bm.user_id
			where bm.board_id = $1 and bm.user_id = $2 and wm.is_active
		) or exists (
			select 1 from taskflow.workspace_members
			where user_id = $2 and is_active and role = 'ADMIN'
		)
	`, boardID, userID).Scan(&exists)
	return exists, err
}

func sanitizeFileName(name string) string {
	name = strings.TrimSpace(name)
	name = strings.Map(func(r rune) rune {
		if r < 32 || r == 127 {
			return -1
		}
		if r == '/' || r == '\\' {
			return '-'
		}
		return r
	}, name)
	if name == "" {
		return "attachment"
	}
	if len(name) > 255 {
		name = name[:255]
	}
	return name
}

func normalizeAttachment(attachment CommentAttachmentInput) CommentAttachmentInput {
	attachment.FileName = sanitizeFileName(attachment.FileName)
	attachment.StoragePath = path.Clean(strings.ReplaceAll(attachment.StoragePath, "\\", "/"))
	attachment.MimeType = strings.ToLower(strings.TrimSpace(attachment.MimeType))
	return attachment
}

func ValidateAttachment(attachment CommentAttachmentInput, boardID, taskID string) error {
	if attachment.SizeBytes <= 0 {
		return ErrInvalidAttachment
	}
	if len(attachment.FileName) == 0 || len(attachment.FileName) > 255 {
		return ErrInvalidAttachment
	}
	if !allowedMime(attachment.MimeType, attachment.SizeBytes) {
		return ErrInvalidAttachment
	}
	attachmentPath := path.Clean(strings.ReplaceAll(attachment.StoragePath, "\\", "/"))
	prefix := "boards/" + boardID + "/tasks/" + taskID + "/"
	if !strings.HasPrefix(attachmentPath, prefix) || strings.Contains(attachmentPath, "..") {
		return ErrInvalidAttachment
	}
	return nil
}

func allowedMime(mimeType string, size int64) bool {
	images := map[string]bool{
		"image/jpeg": true, "image/png": true, "image/webp": true, "image/gif": true,
	}
	if images[mimeType] {
		return size <= 10*1024*1024
	}
	allowed := map[string]bool{
		"application/pdf": true,
		"application/vnd.openxmlformats-officedocument.wordprocessingml.document": true,
		"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":       true,
		"text/plain":      true,
		"text/markdown":   true,
		"application/zip": true,
	}
	return allowed[mimeType] && size <= 25*1024*1024
}

func (s *Store) UpdateThreadComment(ctx context.Context, id, actorID string, input UpdateCommentInput) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var taskID string
	err = tx.QueryRow(ctx, `
		select task_id::text from taskflow.comments
		where id = $1 and deleted_at is null for update
	`, id).Scan(&taskID)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}

	if input.BodyHTML != nil || input.PlainText != nil {
		if input.BodyHTML == nil || input.PlainText == nil {
			return ErrInvalidComment
		}
		var boardID, oldMentions string
		if err := tx.QueryRow(ctx, `
			select t.board_id::text, coalesce(array_to_string(c.mentions, ','), '')
			from taskflow.comments c
			join taskflow.tasks t on t.id = c.task_id
			where c.id = $1
		`, id).Scan(&boardID, &oldMentions); err != nil {
			return err
		}
		previousMentions := splitMentionIDs(oldMentions)
		mentionIDs, mentionStrings, err := resolveCommentMentions(ctx, tx, boardID, actorID, input.MentionIDs, previousMentions, input.MentionEveryone)
		if err != nil {
			return err
		}
		addedMentionIDs := newlyMentionedIDs(mentionStrings, previousMentions)
		if _, err := tx.Exec(ctx, `
			update taskflow.comments
			set body = $2, body_html = $3, plain_text = $2, mentions = $4::uuid[],
				edited_at = now(), updated_at = now()
			where id = $1
		`, id, *input.PlainText, *input.BodyHTML, mentionIDs); err != nil {
			return err
		}
		// Only mentions added by this edit are notified. Existing mentions were
		// notified when they were first added and removals send nothing. A fresh
		// batch ID keeps each edit's direct delivery independent.
		if len(addedMentionIDs) > 0 {
			for _, mentionID := range addedMentionIDs {
				if _, err := tx.Exec(ctx, `
					insert into taskflow.task_watchers (task_id, user_id) values ($1, $2)
					on conflict do nothing
				`, taskID, mentionID); err != nil {
					return err
				}
			}
			if err := s.deliverCommentMentions(ctx, tx, commentMentionDelivery{
				TaskID: taskID, BoardID: boardID, ActorID: actorID,
				PlainText: *input.PlainText, MentionIDs: addedMentionIDs,
				BatchID: uuid.NewString(), EmailEnabled: input.NotificationEmailEnabled,
			}); err != nil {
				return err
			}
			if err := s.mergePendingCommentMentionPayload(ctx, tx, taskID, id, addedMentionIDs); err != nil {
				return err
			}
		}
	}

	if input.Resolved != nil {
		if *input.Resolved {
			if _, err := tx.Exec(ctx, `
				update taskflow.comments
				set resolved = true, resolved_by = $2, resolved_at = now(), updated_at = now()
				where id = $1
			`, id, actorID); err != nil {
				return err
			}
		} else {
			if _, err := tx.Exec(ctx, `
				update taskflow.comments
				set resolved = false, resolved_by = null, resolved_at = null, updated_at = now()
				where id = $1
			`, id); err != nil {
				return err
			}
		}
	}
	if input.AssigneeSet {
		if _, err := tx.Exec(ctx, `
			update taskflow.comments set assignee_id = $2, updated_at = now()
			where id = $1
		`, id, input.AssigneeID); err != nil {
			return err
		}
	}
	if input.Pinned != nil {
		if _, err := tx.Exec(ctx, `
			update taskflow.comments set pinned = $2, updated_at = now()
			where id = $1
		`, id, *input.Pinned); err != nil {
			return err
		}
	}
	return tx.Commit(ctx)
}

func (s *Store) DeleteThreadComment(ctx context.Context, id, actorID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var existingID string
	err = tx.QueryRow(ctx, `
		select id::text from taskflow.comments
		where id = $1 and deleted_at is null for update
	`, id).Scan(&existingID)
	_ = existingID
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		update taskflow.comments
		set deleted_at = now(), updated_at = now(), body = '', body_html = '', plain_text = ''
		where id = $1
	`, id); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		update taskflow.attachments set deleted_at = now()
		where comment_id = $1 and deleted_at is null
	`, id); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) CommentByID(ctx context.Context, taskID, commentID, userID string) (model.TaskComment, error) {
	thread, err := s.Thread(ctx, taskID, userID)
	if err != nil {
		return model.TaskComment{}, err
	}
	for _, comment := range thread.Comments {
		if comment.ID == commentID {
			return comment, nil
		}
		for _, reply := range comment.Replies {
			if reply.ID == commentID {
				return reply, nil
			}
		}
	}
	return model.TaskComment{}, ErrNotFound
}

func (s *Store) ListTaskAttachments(ctx context.Context, taskID string) ([]model.Attachment, error) {
	rows, err := s.pool.Query(ctx, `
		select a.id::text, a.task_id::text, a.comment_id::text, a.file_name,
			a.mime_type, a.size_bytes, a.storage_path, a.width, a.height,
			a.duration_sec, a.uploaded_by::text, coalesce(p.name, ''),
			p.email, a.created_at
		from taskflow.attachments a
		left join taskflow.profiles p on p.user_id = a.uploaded_by
		where a.task_id = $1 and a.comment_id is null and a.deleted_at is null
		order by a.created_at asc
	`, taskID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	attachments := make([]model.Attachment, 0)
	for rows.Next() {
		var attachment model.Attachment
		var uploadedEmail string
		if err := rows.Scan(
			&attachment.ID, &attachment.TaskID, &attachment.CommentID, &attachment.FileName,
			&attachment.MimeType, &attachment.SizeBytes, &attachment.StoragePath,
			&attachment.Width, &attachment.Height, &attachment.DurationSec,
			&attachment.UploadedBy, &attachment.UploadedByName, &uploadedEmail,
			&attachment.CreatedAt,
		); err != nil {
			return nil, err
		}
		if attachment.UploadedByName == "" {
			attachment.UploadedByName = workspaceName(uploadedEmail)
		}
		attachments = append(attachments, attachment)
	}
	return attachments, rows.Err()
}

func (s *Store) AddTaskAttachment(ctx context.Context, taskID, boardID, actorID, actorEmail string, input CommentAttachmentInput) (model.Attachment, error) {
	input = normalizeAttachment(input)
	if err := ValidateAttachment(input, boardID, taskID); err != nil {
		return model.Attachment{}, err
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Attachment{}, err
	}
	defer tx.Rollback(ctx)

	var attachment model.Attachment
	err = tx.QueryRow(ctx, `
		insert into taskflow.attachments
			(board_id, task_id, uploaded_by, uploaded_by_email,
			 storage_path, file_name, mime_type, size_bytes, width, height, duration_sec)
		values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
		returning id::text, task_id::text, comment_id::text, file_name, mime_type,
			size_bytes, storage_path, width, height, duration_sec, uploaded_by::text, created_at
	`, boardID, taskID, actorID, actorEmail, input.StoragePath, input.FileName,
		input.MimeType, input.SizeBytes, input.Width, input.Height, input.DurationSec).Scan(
		&attachment.ID, &attachment.TaskID, &attachment.CommentID, &attachment.FileName,
		&attachment.MimeType, &attachment.SizeBytes, &attachment.StoragePath,
		&attachment.Width, &attachment.Height, &attachment.DurationSec,
		&attachment.UploadedBy, &attachment.CreatedAt,
	)
	if err != nil {
		return model.Attachment{}, err
	}
	attachment.UploadedByName = workspaceName(actorEmail)
	if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.attachment_added",
		"attached "+input.FileName, map[string]any{"fileName": input.FileName}); err != nil {
		return model.Attachment{}, err
	}
	if err := s.addNotificationEvent(ctx, tx, boardID, taskID, actorID,
		notification.EventAttachmentAdded, notification.AttachmentPayload(attachment.ID, input.FileName)); err != nil {
		return model.Attachment{}, err
	}
	return attachment, tx.Commit(ctx)
}

func (s *Store) DeleteAttachment(ctx context.Context, attachmentID, actorID, actorEmail string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var taskID, boardID, fileName string
	err = tx.QueryRow(ctx, `
		select a.task_id::text, t.board_id::text, a.file_name
		from taskflow.attachments a
		join taskflow.tasks t on t.id = a.task_id
		where a.id = $1 and a.deleted_at is null
		for update of a
	`, attachmentID).Scan(&taskID, &boardID, &fileName)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		update taskflow.attachments set deleted_at = now() where id = $1
	`, attachmentID); err != nil {
		return err
	}
	if err := s.addActivity(ctx, tx, taskID, actorID, actorEmail, "task.attachment_deleted",
		"deleted attachment "+fileName, map[string]any{"fileName": fileName}); err != nil {
		return err
	}
	if err := s.addNotificationEvent(ctx, tx, boardID, taskID, actorID,
		notification.EventAttachmentDeleted, notification.AttachmentPayload(attachmentID, fileName)); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) CommentTaskID(ctx context.Context, commentID string) (string, error) {
	var taskID string
	err := s.pool.QueryRow(ctx, `
		select task_id::text from taskflow.comments where id = $1
	`, commentID).Scan(&taskID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return taskID, err
}
