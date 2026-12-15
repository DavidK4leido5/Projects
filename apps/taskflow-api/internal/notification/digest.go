// Package notification holds the pure rules for Taskflow's notifications.
// This file builds the combined daily digest: one in-app notification and one
// plain-text email covering due/overdue reminders and last-24h task updates.
package notification

import (
	"fmt"
	"sort"
	"strings"
	"time"
)

// KindDailyDigest is the in-app notification kind for the combined daily
// summary. Digest builders exclude it from the updates feed that feeds the
// next day's digest.
const KindDailyDigest = "daily.digest"

// DigestHref is the in-app destination carried by a digest notification. A
// digest has no single board or task, so the inbox links to My Tasks.
const DigestHref = "/my-tasks"

// Digest filter kinds. KindUpdate is shared with batched task updates; the
// other two are digest-specific.
const (
	DigestKindDigest   = "digest"
	DigestKindReminder = "reminder"
)

const (
	digestDateLayout = "2006-01-02"
	untitledTask     = "Untitled task"
	// maxDigestUpdateTasks bounds how many updated tasks one digest lists.
	maxDigestUpdateTasks = 8
	// maxDigestLinesPerTask bounds the change lines shown for one updated task.
	maxDigestLinesPerTask = 3
)

// Reminder is one incomplete task due by the end of tomorrow.
type Reminder struct {
	TaskID    string
	TaskTitle string
	BoardName string
	DueDate   string // YYYY-MM-DD in the app timezone
}

// Update is one task's notifications from the last 24 hours, grouped by task.
type Update struct {
	TaskID    string
	TaskTitle string
	BoardName string
	Lines     []string
	LatestAt  time.Time
}

// DigestInput is the data needed to render one user's daily digest.
type DigestInput struct {
	UserName  string
	Today     string // YYYY-MM-DD in the app timezone
	Reminders []Reminder
	Updates   []Update
	AppURL    string
}

// Digest is the rendered copy for one user's daily digest: one in-app
// notification and one plain-text email.
type Digest struct {
	Title         string
	Subject       string
	Lines         []string
	Body          string
	EmailBody     string
	Kinds         []string
	Href          string
	EventCount    int
	ReminderCount int
	UpdateCount   int
}

// BuildDigest renders the combined digest. It returns false when there is
// nothing to send, which keeps empty digests out of both the inbox and email.
func BuildDigest(input DigestInput) (Digest, bool) {
	reminders := normalizeReminders(input.Reminders)
	updates := normalizeUpdates(input.Updates)
	if len(reminders) == 0 && len(updates) == 0 {
		return Digest{}, false
	}

	lines := make([]string, 0, len(reminders)+len(updates)*2)
	for _, reminder := range reminders {
		lines = append(lines, reminderLine(reminder, input.Today))
	}
	lines = append(lines, updateSectionLines(updates)...)

	reminderCount := len(reminders)
	updateCount := len(updates)
	title := digestTitle(reminderCount, updateCount)
	return Digest{
		Title:         title,
		Subject:       title,
		Lines:         lines,
		Body:          strings.Join(lines, "\n"),
		EmailBody:     digestEmailBody(input, reminders, updates),
		Kinds:         digestKinds(reminderCount, updateCount),
		Href:          DigestHref,
		EventCount:    reminderCount + updateCount,
		ReminderCount: reminderCount,
		UpdateCount:   updateCount,
	}, true
}

// Payload returns the browser notification payload for the in-app digest row.
// The digest has no board or task id, so href carries the destination.
func (d Digest) Payload() map[string]any {
	return map[string]any{
		"lines":      d.Lines,
		"href":       d.Href,
		"eventCount": d.EventCount,
	}
}

// ReminderLabel renders when a task is due relative to today: Overdue (with
// the due date), Due today, or Due tomorrow. Dates are formatted as Jan 2,
// adding the year when it differs from today's year.
func ReminderLabel(dueDate, today string) string {
	due := strings.TrimSpace(dueDate)
	day := strings.TrimSpace(today)
	if due == "" {
		return "Due"
	}
	dueTime, dueErr := time.Parse(digestDateLayout, due)
	todayTime, todayErr := time.Parse(digestDateLayout, day)
	if dueErr != nil || todayErr != nil {
		switch {
		case due == day:
			return "Due today"
		case due < day:
			return "Overdue (" + due + ")"
		default:
			return "Due (" + due + ")"
		}
	}
	switch {
	case dueTime.Before(todayTime):
		return "Overdue (" + digestDateLabel(dueTime, todayTime) + ")"
	case dueTime.Equal(todayTime):
		return "Due today"
	case dueTime.Equal(todayTime.AddDate(0, 0, 1)):
		return "Due tomorrow"
	default:
		return "Due (" + digestDateLabel(dueTime, todayTime) + ")"
	}
}

func normalizeReminders(reminders []Reminder) []Reminder {
	out := make([]Reminder, 0, len(reminders))
	for _, reminder := range reminders {
		reminder.TaskID = strings.TrimSpace(reminder.TaskID)
		reminder.TaskTitle = strings.TrimSpace(reminder.TaskTitle)
		reminder.BoardName = strings.TrimSpace(reminder.BoardName)
		reminder.DueDate = strings.TrimSpace(reminder.DueDate)
		if reminder.TaskTitle == "" && reminder.DueDate == "" {
			continue
		}
		out = append(out, reminder)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if out[i].DueDate != out[j].DueDate {
			return out[i].DueDate < out[j].DueDate
		}
		if out[i].BoardName != out[j].BoardName {
			return out[i].BoardName < out[j].BoardName
		}
		if out[i].TaskTitle != out[j].TaskTitle {
			return out[i].TaskTitle < out[j].TaskTitle
		}
		return out[i].TaskID < out[j].TaskID
	})
	return out
}

func normalizeUpdates(updates []Update) []Update {
	out := make([]Update, 0, len(updates))
	for _, update := range updates {
		update.TaskID = strings.TrimSpace(update.TaskID)
		update.TaskTitle = strings.TrimSpace(update.TaskTitle)
		update.BoardName = strings.TrimSpace(update.BoardName)
		update.Lines = uniqueDigestLines(update.Lines)
		if len(update.Lines) == 0 {
			continue
		}
		out = append(out, update)
	}
	sort.SliceStable(out, func(i, j int) bool {
		if !out[i].LatestAt.Equal(out[j].LatestAt) {
			return out[i].LatestAt.After(out[j].LatestAt)
		}
		if out[i].TaskTitle != out[j].TaskTitle {
			return out[i].TaskTitle < out[j].TaskTitle
		}
		if out[i].BoardName != out[j].BoardName {
			return out[i].BoardName < out[j].BoardName
		}
		return out[i].TaskID < out[j].TaskID
	})
	return out
}

func uniqueDigestLines(lines []string) []string {
	out := make([]string, 0, len(lines))
	seen := make(map[string]bool, len(lines))
	for _, line := range lines {
		line = strings.TrimSpace(line)
		if line == "" || seen[line] {
			continue
		}
		seen[line] = true
		out = append(out, line)
	}
	return out
}

func reminderLine(reminder Reminder, today string) string {
	return ReminderLabel(reminder.DueDate, today) + ": " + taskRef(reminder.TaskTitle, reminder.BoardName)
}

// taskRef renders a task as "Title (Board)" and drops the board when blank.
func taskRef(title, board string) string {
	title = strings.TrimSpace(title)
	if title == "" {
		title = untitledTask
	}
	if board = strings.TrimSpace(board); board != "" {
		return title + " (" + board + ")"
	}
	return title
}

// updateSectionLines renders each updated task as "Task (Board): change"
// bullets. Per-task lines and the number of tasks are capped; overflow is
// summarized in a trailing line so the digest stays readable.
func updateSectionLines(updates []Update) []string {
	if len(updates) == 0 {
		return nil
	}
	shown := updates
	extra := 0
	if len(shown) > maxDigestUpdateTasks {
		extra = len(shown) - maxDigestUpdateTasks
		shown = shown[:maxDigestUpdateTasks]
	}
	lines := make([]string, 0, len(shown)*2)
	for _, update := range shown {
		ref := taskRef(update.TaskTitle, update.BoardName)
		changes := update.Lines
		more := 0
		if len(changes) > maxDigestLinesPerTask {
			more = len(changes) - (maxDigestLinesPerTask - 1)
			changes = changes[:maxDigestLinesPerTask-1]
		}
		for _, change := range changes {
			lines = append(lines, ref+": "+change)
		}
		if more > 0 {
			lines = append(lines, fmt.Sprintf("%s: and %d more changes", ref, more))
		}
	}
	if extra > 0 {
		lines = append(lines, fmt.Sprintf("and %d more tasks with updates", extra))
	}
	return lines
}

func digestTitle(reminders, updates int) string {
	parts := make([]string, 0, 2)
	if reminders > 0 {
		parts = append(parts, fmt.Sprintf("%d due", reminders))
	}
	if updates > 0 {
		label := "updates"
		if updates == 1 {
			label = "update"
		}
		parts = append(parts, fmt.Sprintf("%d %s", updates, label))
	}
	return "Daily summary: " + strings.Join(parts, ", ")
}

func digestKinds(reminders, updates int) []string {
	kinds := []string{DigestKindDigest}
	if updates > 0 {
		kinds = append(kinds, KindUpdate)
	}
	if reminders > 0 {
		kinds = append(kinds, DigestKindReminder)
	}
	return kinds
}

func digestEmailBody(input DigestInput, reminders []Reminder, updates []Update) string {
	var builder strings.Builder
	if name := strings.TrimSpace(input.UserName); name != "" {
		builder.WriteString("Hi ")
		builder.WriteString(name)
		builder.WriteString(",\n\n")
	} else {
		builder.WriteString("Hi there,\n\n")
	}
	builder.WriteString("Here is your Taskflow daily summary for ")
	builder.WriteString(digestTodayLabel(input.Today))
	builder.WriteString(".\n")

	if len(reminders) > 0 {
		builder.WriteString("\nDUE SOON & OVERDUE\n")
		for _, reminder := range reminders {
			builder.WriteString("- ")
			builder.WriteString(reminderLine(reminder, input.Today))
			builder.WriteString("\n")
		}
	}
	if updateLines := updateSectionLines(updates); len(updateLines) > 0 {
		builder.WriteString("\nUPDATES TO YOUR TASKS\n")
		for _, line := range updateLines {
			builder.WriteString("- ")
			builder.WriteString(line)
			builder.WriteString("\n")
		}
	}
	builder.WriteString("\nView your tasks: ")
	builder.WriteString(strings.TrimRight(strings.TrimSpace(input.AppURL), "/"))
	builder.WriteString(DigestHref)
	builder.WriteString("\n")
	return builder.String()
}

func digestTodayLabel(today string) string {
	today = strings.TrimSpace(today)
	parsed, err := time.Parse(digestDateLayout, today)
	if err != nil {
		if today != "" {
			return today
		}
		return "today"
	}
	return parsed.Format("Jan 2, 2006")
}

// digestDateLabel formats a due date as Jan 2, adding the year when it is not
// the current year.
func digestDateLabel(date, today time.Time) string {
	if date.Year() == today.Year() {
		return date.Format("Jan 2")
	}
	return date.Format("Jan 2, 2006")
}
