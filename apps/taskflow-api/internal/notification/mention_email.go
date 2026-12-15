package notification

import "strings"

const (
	// mentionActorFallback matches the batched notification copy when the
	// commenter has no display name.
	mentionActorFallback = "A teammate"
	// mentionTaskFallback keeps the subject and body readable when a job has no
	// task title.
	mentionTaskFallback = "this task"
	// maxMentionCommentRunes matches the API comment limit (20,000 bytes), so
	// every valid comment is carried in full. The cap is defensive only.
	maxMentionCommentRunes = 20000
)

// MentionSubject renders the subject for a direct comment-mention email:
// "<Actor> mentioned you on <Task>". Blank names fall back to "A teammate" and
// "this task" so the subject is never empty.
func MentionSubject(actorName, taskTitle string) string {
	return mentionActor(actorName) + " mentioned you on " + mentionTask(taskTitle)
}

// MentionEmailBody renders the plain-text body for a direct comment-mention
// email. It names the actor, the task, and the board, includes the comment
// itself (line breaks preserved, capped defensively at 20,000 runes), and links straight to
// the task. email.Sender renders the HTML part from this plain text.
func MentionEmailBody(job EmailJob, appURL string) string {
	var builder strings.Builder
	builder.WriteString(mentionActor(job.ActorName))
	builder.WriteString(" mentioned you in a comment on ")
	builder.WriteString(mentionTask(job.TaskTitle))
	if board := strings.TrimSpace(job.BoardName); board != "" {
		builder.WriteString(" in the ")
		builder.WriteString(board)
		builder.WriteString(" board")
	}
	builder.WriteString(".\n\n")

	if comment := mentionCommentText(job.CommentText, maxMentionCommentRunes); comment != "" {
		builder.WriteString(comment)
		builder.WriteString("\n\n")
	}

	builder.WriteString("View task: ")
	builder.WriteString(strings.TrimRight(appURL, "/"))
	builder.WriteString("/boards/")
	builder.WriteString(job.BoardID)
	builder.WriteString("/tasks/")
	builder.WriteString(job.TaskID)
	builder.WriteString("\n")
	return builder.String()
}

func mentionActor(actorName string) string {
	if actor := strings.TrimSpace(actorName); actor != "" {
		return actor
	}
	return mentionActorFallback
}

func mentionTask(taskTitle string) string {
	if task := strings.TrimSpace(taskTitle); task != "" {
		return task
	}
	return mentionTaskFallback
}

// mentionCommentText preserves the comment's line breaks and caps it at limit
// runes, appending an ellipsis when it had to cut. Only the outer whitespace is
// trimmed so the comment sits cleanly between the intro and the task link.
func mentionCommentText(text string, limit int) string {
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
