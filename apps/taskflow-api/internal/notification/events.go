// Package notification holds the pure rules for Taskflow's batched
// notifications: readiness, recipient resolution, and batch summaries. It has
// no database or network dependency so the behavior can be unit tested.
package notification

import (
	"encoding/json"
	"sort"
	"strings"
	"time"
)

// Notification event types stored in taskflow.notification_events.
const (
	EventTaskUpdated        = "task.updated"
	EventAssigneesChanged   = "task.assignees_changed"
	EventLabelsChanged      = "task.labels_changed"
	EventChecklistAdded     = "task.checklist_added"
	EventChecklistCompleted = "task.checklist_completed"
	EventChecklistReopened  = "task.checklist_reopened"
	EventChecklistRenamed   = "task.checklist_renamed"
	EventChecklistDeleted   = "task.checklist_deleted"
	EventCommentAdded       = "task.comment_added"
	EventAttachmentAdded    = "task.attachment_added"
	EventAttachmentDeleted  = "task.attachment_deleted"
)

// KindNotificationBatch is the email queue envelope kind for a batched
// notification email.
const KindNotificationBatch = "notification.batch"

// KindCommentMention is the email queue envelope kind for an immediate direct
// comment-mention email. It is sent directly to the mentioned user instead of
// waiting for a notification batch.
const KindCommentMention = "comment.mention"

// Payload keys shared by the API writers and the flush consumers.
const (
	payloadChanges    = "changes"
	payloadAdded      = "added"
	payloadRemoved    = "removed"
	payloadLabel      = "label"
	payloadFrom       = "from"
	payloadTo         = "to"
	payloadCommentID  = "commentId"
	payloadExcerpt    = "excerpt"
	payloadMentionIDs = "mentionIds"
	payloadParentID   = "parentId"
	payloadAttachment = "attachmentId"
	payloadFileName   = "fileName"
)

// Event is one pending notification event. ParentAuthorID is filled in by the
// flush for reply comments before recipients are resolved; it is not part of
// the stored payload.
type Event struct {
	ID             string
	BoardID        string
	TaskID         string
	ActorID        string
	Type           string
	Payload        map[string]any
	OccurredAt     time.Time
	ParentAuthorID string
}

// Change is one structured field change produced by UpdateTask from the
// existing task activity diff.
type Change struct {
	Type string `json:"type"`
	From string `json:"from,omitempty"`
	To   string `json:"to,omitempty"`
}

// EmailJob is the PGMQ email_queue envelope for a batched notification email
// or a direct comment-mention email (KindCommentMention). The mention-only
// fields are omitted from batch envelopes.
type EmailJob struct {
	Kind        string   `json:"kind"`
	BatchID     string   `json:"batchId"`
	UserID      string   `json:"userId"`
	To          string   `json:"to"`
	Subject     string   `json:"subject"`
	TaskID      string   `json:"taskId"`
	BoardID     string   `json:"boardId"`
	TaskTitle   string   `json:"taskTitle"`
	Lines       []string `json:"lines"`
	EventCount  int      `json:"eventCount"`
	ActorName   string   `json:"actorName,omitempty"`
	BoardName   string   `json:"boardName,omitempty"`
	CommentText string   `json:"commentText,omitempty"`
}

// UpdatePayload wraps the structured UpdateTask changes in one task.updated
// event.
func UpdatePayload(changes []Change) map[string]any {
	return map[string]any{payloadChanges: changes}
}

// AssigneesPayload builds the task.assignees_changed payload.
func AssigneesPayload(added, removed []string) map[string]any {
	return map[string]any{
		payloadAdded:   nonNilStrings(added),
		payloadRemoved: nonNilStrings(removed),
	}
}

// LabelsPayload builds the task.labels_changed payload.
func LabelsPayload(added, removed []string) map[string]any {
	return map[string]any{
		payloadAdded:   nonNilStrings(added),
		payloadRemoved: nonNilStrings(removed),
	}
}

// ChecklistPayload builds the task.checklist_* payload for one item.
func ChecklistPayload(label string) map[string]any {
	return map[string]any{payloadLabel: label}
}

// ChecklistRenamePayload builds the task.checklist_renamed payload.
func ChecklistRenamePayload(from, to string) map[string]any {
	return map[string]any{payloadFrom: from, payloadTo: to}
}

// CommentPayload builds the task.comment_added payload. parentID is empty for
// top-level comments.
func CommentPayload(commentID, excerpt string, mentionIDs []string, parentID string) map[string]any {
	payload := map[string]any{
		payloadCommentID:  commentID,
		payloadExcerpt:    excerpt,
		payloadMentionIDs: nonNilStrings(mentionIDs),
	}
	if parentID != "" {
		payload[payloadParentID] = parentID
	}
	return payload
}

// AttachmentPayload builds the task.attachment_added/deleted payload.
func AttachmentPayload(attachmentID, fileName string) map[string]any {
	return map[string]any{
		payloadAttachment: attachmentID,
		payloadFileName:   fileName,
	}
}

// Changes decodes the structured changes of a task.updated event. Anything
// malformed is ignored so one bad row cannot stall a flush.
func Changes(event Event) []Change {
	raw, ok := event.Payload[payloadChanges]
	if !ok {
		return nil
	}
	var changes []Change
	decode(raw, &changes)
	return changes
}

// MentionIDs returns the deduplicated mention user IDs of a comment event.
func MentionIDs(payload map[string]any) []string {
	ids := stringSlice(payload, payloadMentionIDs)
	out := make([]string, 0, len(ids))
	seen := make(map[string]bool, len(ids))
	for _, id := range ids {
		id = strings.TrimSpace(id)
		if id == "" || seen[id] {
			continue
		}
		seen[id] = true
		out = append(out, id)
	}
	return out
}

// PayloadString reads a string field from a payload map.
func PayloadString(payload map[string]any, key string) string {
	value, _ := payload[key].(string)
	return value
}

// Excerpt collapses whitespace and caps plain text at limit runes, appending an
// ellipsis when it had to cut.
func Excerpt(text string, limit int) string {
	compact := strings.Join(strings.Fields(text), " ")
	if limit <= 0 {
		return compact
	}
	runes := []rune(compact)
	if len(runes) <= limit {
		return compact
	}
	if limit <= 3 {
		return string(runes[:limit])
	}
	return strings.TrimSpace(string(runes[:limit-3])) + "..."
}

// EmailBody renders the plain body for a notification.batch email: intro,
// bullets, then the link. A board invitation has no task id, so it links the
// board instead of a task.
func EmailBody(job EmailJob, appURL string) string {
	var builder strings.Builder
	if job.TaskID == "" {
		builder.WriteString(job.Subject)
		builder.WriteString(":\n\n")
	} else {
		builder.WriteString("Updates on ")
		builder.WriteString(job.TaskTitle)
		builder.WriteString(":\n\n")
	}
	for _, line := range job.Lines {
		builder.WriteString("- ")
		builder.WriteString(line)
		builder.WriteString("\n")
	}
	builder.WriteString("\nView ")
	if job.TaskID == "" {
		builder.WriteString("board: ")
	} else {
		builder.WriteString("task: ")
	}
	builder.WriteString(strings.TrimRight(appURL, "/"))
	builder.WriteString("/boards/")
	builder.WriteString(job.BoardID)
	if job.TaskID != "" {
		builder.WriteString("/tasks/")
		builder.WriteString(job.TaskID)
	}
	builder.WriteString("\n")
	return builder.String()
}

// Semantic notification kinds used by the browser notification filters.
const (
	KindAssigned   = "assigned"
	KindUpdate     = "update"
	KindChecklist  = "checklist"
	KindComment    = "comment"
	KindMention    = "mention"
	KindAttachment = "attachment"
)

// Kinds returns the semantic filter kinds present in a set of events, in first
// appearance order. A comment that mentions someone yields both comment and
// mention.
func Kinds(events []Event) []string {
	kinds := make([]string, 0, 4)
	seen := make(map[string]bool, 4)
	add := func(kind string) {
		if kind == "" || seen[kind] {
			return
		}
		seen[kind] = true
		kinds = append(kinds, kind)
	}
	for _, event := range events {
		switch event.Type {
		case EventAssigneesChanged:
			add(KindAssigned)
		case EventCommentAdded:
			add(KindComment)
			if len(MentionIDs(event.Payload)) > 0 {
				add(KindMention)
			}
		case EventChecklistAdded, EventChecklistCompleted, EventChecklistReopened,
			EventChecklistRenamed, EventChecklistDeleted:
			add(KindChecklist)
		case EventAttachmentAdded, EventAttachmentDeleted:
			add(KindAttachment)
		case EventLabelsChanged, EventTaskUpdated:
			add(KindUpdate)
		}
	}
	return kinds
}

// BatchKind picks the primary semantic kind for a set of events.
func BatchKind(events []Event) string {
	kinds := Kinds(events)
	if len(kinds) == 0 {
		return KindUpdate
	}
	return kinds[0]
}

// RecipientKinds returns the semantic filter kinds for one resolved recipient.
// Unlike Kinds it is recipient-aware: "assigned" only applies to the user who
// was actually added, and "mention" only applies to a user who was actually
// mentioned. Other recipients still see the assignment or comment as an
// update/comment so the inbox filters tell the truth.
func RecipientKinds(recipient Recipient) []string {
	kinds := make([]string, 0, 4)
	seen := make(map[string]bool, 4)
	add := func(kind string) {
		if kind == "" || seen[kind] {
			return
		}
		seen[kind] = true
		kinds = append(kinds, kind)
	}

	if recipient.NewAssignee {
		add(KindAssigned)
	}
	if recipient.Mentioned {
		add(KindMention)
	}
	for _, event := range recipient.Events {
		switch event.Type {
		case EventCommentAdded:
			add(KindComment)
		case EventChecklistAdded, EventChecklistCompleted, EventChecklistReopened,
			EventChecklistRenamed, EventChecklistDeleted:
			add(KindChecklist)
		case EventAttachmentAdded, EventAttachmentDeleted:
			add(KindAttachment)
		default:
			add(KindUpdate)
		}
	}
	return kinds
}

// RecipientKind picks the primary notification kind for one resolved recipient.
func RecipientKind(recipient Recipient) string {
	if recipient.NewAssignee {
		return KindAssigned
	}
	if recipient.Mentioned {
		return KindMention
	}
	kinds := RecipientKinds(recipient)
	if len(kinds) == 0 {
		return KindUpdate
	}
	return kinds[0]
}

func decode(raw any, destination any) {
	encoded, err := json.Marshal(raw)
	if err != nil {
		return
	}
	_ = json.Unmarshal(encoded, destination)
}

func stringSlice(payload map[string]any, key string) []string {
	raw, ok := payload[key]
	if !ok {
		return nil
	}
	if values, ok := raw.([]string); ok {
		return values
	}
	var values []string
	decode(raw, &values)
	return values
}

func nonNilStrings(values []string) []string {
	if values == nil {
		return []string{}
	}
	return values
}

func uniqueStrings(values []string) []string {
	out := make([]string, 0, len(values))
	seen := make(map[string]bool, len(values))
	for _, value := range values {
		value = strings.TrimSpace(value)
		if value == "" || seen[value] {
			continue
		}
		seen[value] = true
		out = append(out, value)
	}
	return out
}

func containsString(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}

func sortedStrings(values []string) []string {
	out := append([]string(nil), values...)
	sort.Strings(out)
	return out
}
