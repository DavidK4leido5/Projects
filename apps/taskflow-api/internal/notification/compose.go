package notification

import (
	"fmt"
	"strings"
)

// maxBatchLines is the content line cap. Extra lines collapse into one
// "and N more changes" line.
const maxBatchLines = 6

// RenderContext carries the display data needed to render one batch.
type RenderContext struct {
	TaskTitle string
	// Names maps user IDs to display names for assignment copy.
	Names map[string]string
}

// Copy is the rendered notification/email content for one recipient.
type Copy struct {
	Subject    string
	Lines      []string
	EventCount int
}

// Compose builds the body lines and subject for one recipient. It returns
// false when nothing relevant remains after self-action exclusion.
func Compose(recipient Recipient, ctx RenderContext) (Copy, bool) {
	if len(recipient.Events) == 0 {
		return Copy{}, false
	}
	lines := composeLines(recipient, ctx)
	if len(lines) == 0 {
		return Copy{}, false
	}
	if len(lines) > maxBatchLines {
		more := len(lines) - maxBatchLines
		lines = append(lines[:maxBatchLines], fmt.Sprintf("and %d more changes", more))
	}
	return Copy{
		Subject:    subjectFor(recipient, ctx),
		Lines:      lines,
		EventCount: len(recipient.Events),
	}, true
}

// StatusTitle renders a task status for activity and notification copy.
func StatusTitle(status string) string {
	switch status {
	case "backlog":
		return "Backlog"
	case "todo":
		return "To Do"
	case "in_progress":
		return "In Progress"
	case "in_review":
		return "In Review"
	case "done":
		return "Done"
	default:
		return status
	}
}

// PriorityTitle renders a task priority for notification copy.
func PriorityTitle(priority string) string {
	switch priority {
	case "low":
		return "Low"
	case "medium":
		return "Medium"
	case "high":
		return "High"
	case "urgent":
		return "Urgent"
	default:
		return priority
	}
}

func composeLines(recipient Recipient, ctx RenderContext) []string {
	lines := make([]string, 0, 8)
	// Direct-address lines go first so the line cap can never drop them.
	if recipient.NewAssignee {
		lines = append(lines, nameFor(ctx, latestEventActor(recipient.Events, EventAssigneesChanged))+" assigned you to this task")
	}
	if recipient.Mentioned {
		lines = append(lines, "mentioned you in a comment")
	}
	if recipient.ParentAuthor {
		lines = append(lines, "replied to your comment")
	}
	lines = append(lines, assignmentLines(recipient, ctx)...)
	lines = append(lines, updateLines(recipient.Events)...)
	lines = append(lines, labelLines(recipient.Events)...)
	lines = append(lines, checklistLines(recipient.Events)...)
	lines = append(lines, commentLines(recipient)...)
	lines = append(lines, attachmentLines(recipient.Events)...)
	return lines
}

func subjectFor(recipient Recipient, ctx RenderContext) string {
	if recipient.NewAssignee {
		return fmt.Sprintf("%s assigned you to %s", nameFor(ctx, latestEventActor(recipient.Events, EventAssigneesChanged)), ctx.TaskTitle)
	}
	if recipient.Mentioned {
		return fmt.Sprintf("%s mentioned you on %s", nameFor(ctx, latestEventActor(recipient.Events, EventCommentAdded)), ctx.TaskTitle)
	}
	comments, updates := 0, 0
	for _, event := range recipient.Events {
		if event.Type == EventCommentAdded {
			comments++
			continue
		}
		updates++
	}
	if comments > 0 && updates == 0 {
		if comments == 1 {
			return "New comment on " + ctx.TaskTitle
		}
		return fmt.Sprintf("%d new comments on %s", comments, ctx.TaskTitle)
	}
	if len(recipient.Events) == 1 {
		return "1 update on " + ctx.TaskTitle
	}
	return fmt.Sprintf("%d updates on %s", len(recipient.Events), ctx.TaskTitle)
}

func latestEventActor(events []Event, eventType string) string {
	actor := ""
	for _, event := range events {
		if event.Type == eventType {
			actor = event.ActorID
		}
	}
	return actor
}

func nameFor(ctx RenderContext, userID string) string {
	if name := strings.TrimSpace(ctx.Names[userID]); name != "" {
		return name
	}
	return "A teammate"
}

func assignmentLines(recipient Recipient, ctx RenderContext) []string {
	added := make([]string, 0)
	removed := make([]string, 0)
	for _, event := range recipient.Events {
		if event.Type != EventAssigneesChanged {
			continue
		}
		added = append(added, stringSlice(event.Payload, payloadAdded)...)
		removed = append(removed, stringSlice(event.Payload, payloadRemoved)...)
	}
	added = uniqueStrings(added)
	removed = uniqueStrings(removed)
	if recipient.NewAssignee {
		// The direct-address line already covers this recipient; list only the
		// other assignments in the batch. The recipient's own removals are
		// dropped too: a remove-then-re-add batch ends in the assigned state.
		others := make([]string, 0, len(added))
		for _, userID := range added {
			if userID != recipient.UserID {
				others = append(others, userID)
			}
		}
		added = others
		remaining := make([]string, 0, len(removed))
		for _, userID := range removed {
			if userID != recipient.UserID {
				remaining = append(remaining, userID)
			}
		}
		removed = remaining
	}
	if len(added) == 0 && len(removed) == 0 {
		return nil
	}
	lines := make([]string, 0, 2)
	if len(added) > 0 {
		lines = append(lines, "assigned "+nameList(ctx, added))
	}
	if len(removed) > 0 {
		lines = append(lines, "unassigned "+nameList(ctx, removed))
	}
	return lines
}

// nameList renders up to two user names then "and N more".
func nameList(ctx RenderContext, userIDs []string) string {
	names := make([]string, 0, len(userIDs))
	for _, userID := range userIDs {
		names = append(names, nameFor(ctx, userID))
	}
	listed, more := formatList(names, 2)
	if more > 0 {
		return fmt.Sprintf("%s and %d more", listed, more)
	}
	return listed
}

type changePair struct {
	from string
	to   string
}

func updateLines(events []Event) []string {
	statuses := make([]changePair, 0)
	priorities := make([]changePair, 0)
	dues := make([]changePair, 0)
	titleChanged := false
	descriptionChanged := false
	boardChanged := false

	for _, event := range events {
		if event.Type != EventTaskUpdated {
			continue
		}
		for _, change := range Changes(event) {
			switch change.Type {
			case "task.status_changed":
				statuses = append(statuses, changePair{change.From, change.To})
			case "task.priority_changed":
				priorities = append(priorities, changePair{change.From, change.To})
			case "task.due_changed":
				dues = append(dues, changePair{change.From, change.To})
			case "task.title_changed":
				titleChanged = true
			case "task.description_changed":
				descriptionChanged = true
			case "task.board_changed":
				boardChanged = true
			}
		}
	}

	lines := make([]string, 0, 6)
	if len(statuses) > 0 {
		first := statuses[0].from
		last := statuses[len(statuses)-1].to
		if first != last {
			lines = append(lines, fmt.Sprintf("moved this task from %s to %s", StatusTitle(first), StatusTitle(last)))
		}
	}
	if len(priorities) > 0 {
		first := priorities[0].from
		last := priorities[len(priorities)-1].to
		if first != last {
			lines = append(lines, "set priority to "+PriorityTitle(last))
		}
	}
	if len(dues) > 0 {
		first := dues[0].from
		last := dues[len(dues)-1].to
		if first != last {
			if last == "" {
				lines = append(lines, "removed the due date")
			} else {
				lines = append(lines, "set the due date to "+last)
			}
		}
	}
	if titleChanged {
		lines = append(lines, "changed the title")
	}
	if descriptionChanged {
		lines = append(lines, "updated the description")
	}
	if boardChanged {
		lines = append(lines, "moved this task to another board")
	}
	return lines
}

func labelLines(events []Event) []string {
	added := make([]string, 0)
	removed := make([]string, 0)
	for _, event := range events {
		if event.Type != EventLabelsChanged {
			continue
		}
		added = append(added, stringSlice(event.Payload, payloadAdded)...)
		removed = append(removed, stringSlice(event.Payload, payloadRemoved)...)
	}
	added = uniqueStrings(added)
	removed = uniqueStrings(removed)
	if len(added) == 0 && len(removed) == 0 {
		return nil
	}

	netAdded := make([]string, 0, len(added))
	for _, name := range added {
		if !containsString(removed, name) {
			netAdded = append(netAdded, name)
		}
	}
	netRemoved := make([]string, 0, len(removed))
	for _, name := range removed {
		if !containsString(added, name) {
			netRemoved = append(netRemoved, name)
		}
	}

	lines := make([]string, 0, 2)
	if len(netAdded) > 0 {
		lines = append(lines, labelLine("added", netAdded))
	}
	if len(netRemoved) > 0 {
		lines = append(lines, labelLine("removed", netRemoved))
	}
	return lines
}

func labelLine(verb string, names []string) string {
	listed, more := formatList(names, 3)
	if len(names) == 1 {
		return fmt.Sprintf("%s label %s", verb, listed)
	}
	line := fmt.Sprintf("%s labels %s", verb, listed)
	if more > 0 {
		line += fmt.Sprintf(" and %d more", more)
	}
	return line
}

func checklistLines(events []Event) []string {
	added := make([]string, 0)
	completed := make([]string, 0)
	reopened := make([]string, 0)
	deleted := make([]string, 0)
	renamed := make([]changePair, 0)
	for _, event := range events {
		switch event.Type {
		case EventChecklistAdded:
			added = append(added, PayloadString(event.Payload, payloadLabel))
		case EventChecklistCompleted:
			completed = append(completed, PayloadString(event.Payload, payloadLabel))
		case EventChecklistReopened:
			reopened = append(reopened, PayloadString(event.Payload, payloadLabel))
		case EventChecklistRenamed:
			renamed = append(renamed, changePair{
				from: PayloadString(event.Payload, payloadFrom),
				to:   PayloadString(event.Payload, payloadTo),
			})
		case EventChecklistDeleted:
			deleted = append(deleted, PayloadString(event.Payload, payloadLabel))
		}
	}

	lines := make([]string, 0, 5)
	if len(added) > 0 {
		lines = append(lines, checklistCountLine("added", added))
	}
	if len(completed) > 0 {
		lines = append(lines, checklistCountLine("completed", completed))
	}
	if len(reopened) > 0 {
		lines = append(lines, checklistCountLine("reopened", reopened))
	}
	if len(renamed) > 0 {
		if len(renamed) == 1 {
			lines = append(lines, fmt.Sprintf("renamed checklist item %q to %q", renamed[0].from, renamed[0].to))
		} else {
			lines = append(lines, fmt.Sprintf("renamed %d checklist items", len(renamed)))
		}
	}
	if len(deleted) > 0 {
		lines = append(lines, checklistCountLine("deleted", deleted))
	}
	return lines
}

func checklistCountLine(verb string, labels []string) string {
	if len(labels) == 1 {
		return fmt.Sprintf("%s checklist item %q", verb, labels[0])
	}
	listed, more := formatList(labels, 2)
	line := fmt.Sprintf("%s %d checklist items", verb, len(labels))
	if listed != "" {
		line += " (" + listed
		if more > 0 {
			line += fmt.Sprintf(" and %d more", more)
		}
		line += ")"
	}
	return line
}

func commentLines(recipient Recipient) []string {
	comments := make([]Event, 0)
	for _, event := range recipient.Events {
		if event.Type == EventCommentAdded {
			comments = append(comments, event)
		}
	}
	if len(comments) == 0 {
		return nil
	}

	excerpt := PayloadString(comments[len(comments)-1].Payload, payloadExcerpt)
	lines := make([]string, 0, 3)
	if len(comments) == 1 {
		if excerpt == "" {
			lines = append(lines, "left a comment")
		} else {
			lines = append(lines, "commented: "+excerpt)
		}
	} else {
		if excerpt == "" {
			lines = append(lines, fmt.Sprintf("left %d comments", len(comments)))
		} else {
			lines = append(lines, fmt.Sprintf("left %d comments; latest: %s", len(comments), excerpt))
		}
	}
	return lines
}

func attachmentLines(events []Event) []string {
	added := make([]string, 0)
	deleted := make([]string, 0)
	for _, event := range events {
		switch event.Type {
		case EventAttachmentAdded:
			added = append(added, PayloadString(event.Payload, payloadFileName))
		case EventAttachmentDeleted:
			deleted = append(deleted, PayloadString(event.Payload, payloadFileName))
		}
	}
	lines := make([]string, 0, 2)
	if len(added) == 1 {
		lines = append(lines, fmt.Sprintf("attached %q", added[0]))
	} else if len(added) > 1 {
		lines = append(lines, fmt.Sprintf("attached %d files (%s)", len(added), quotedFileList(added)))
	}
	if len(deleted) == 1 {
		lines = append(lines, fmt.Sprintf("deleted attachment %q", deleted[0]))
	} else if len(deleted) > 1 {
		lines = append(lines, fmt.Sprintf("deleted %d attachments (%s)", len(deleted), quotedFileList(deleted)))
	}
	return lines
}

func quotedFileList(fileNames []string) string {
	quoted := make([]string, 0, len(fileNames))
	for _, fileName := range fileNames {
		quoted = append(quoted, fmt.Sprintf("%q", fileName))
	}
	listed, more := formatList(quoted, 2)
	if more > 0 {
		return fmt.Sprintf("%s and %d more", listed, more)
	}
	return listed
}

// formatList joins at most limit values and reports how many were omitted.
func formatList(values []string, limit int) (string, int) {
	if limit <= 0 || len(values) <= limit {
		return strings.Join(values, ", "), 0
	}
	return strings.Join(values[:limit], ", "), len(values) - limit
}
