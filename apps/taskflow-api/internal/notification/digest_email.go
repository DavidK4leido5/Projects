package notification

import (
	"bytes"
	_ "embed"
	"fmt"
	htmlpkg "html"
	"html/template"
	"strings"
	"time"
)

//go:embed digest_email.html
var digestEmailHTMLSource string

var digestEmailTemplate = template.Must(template.New("digest_email").Parse(digestEmailHTMLSource))

type digestEmailReminder struct {
	Title      string
	Board      string
	Badge      string
	BadgeBG    string
	BadgeColor string
	Meta       string
	TextStatus string
}

type digestEmailUpdate struct {
	Title string
	Board string
	Lines []string
	More  int
}

type digestEmailView struct {
	Preheader     string
	DateLabel     string
	UserName      string
	Reminders     []digestEmailReminder
	Updates       []digestEmailUpdate
	ReminderCount int
	UpdateCount   int
	ExtraTasks    int
	CTAURL        string
}

func digestEmailBody(input DigestInput, reminders []Reminder, updates []Update) string {
	view := buildDigestEmailView(input, reminders, updates)
	var b strings.Builder
	if view.UserName != "" {
		b.WriteString("Hi ")
		b.WriteString(view.UserName)
		b.WriteString(",\n")
	} else {
		b.WriteString("Hi there,\n")
	}
	b.WriteString("\nYour daily summary for ")
	b.WriteString(view.DateLabel)
	b.WriteString(".\n")

	if len(view.Reminders) > 0 {
		b.WriteString("\nDUE SOON & OVERDUE\n")
		for _, reminder := range view.Reminders {
			b.WriteString(reminder.Title)
			b.WriteString("\n")
			b.WriteString(joinMeta(reminder.Board, reminder.TextStatus))
			b.WriteString("\n\n")
		}
	}
	if len(view.Updates) > 0 {
		b.WriteString("UPDATES TO YOUR TASKS\n")
		for _, update := range view.Updates {
			b.WriteString(update.Title)
			b.WriteString("\n")
			if update.Board != "" {
				b.WriteString(update.Board)
				b.WriteString("\n")
			}
			for _, line := range update.Lines {
				b.WriteString("- ")
				b.WriteString(line)
				b.WriteString("\n")
			}
			if update.More > 0 {
				b.WriteString(fmt.Sprintf("- And %d more changes\n", update.More))
			}
			b.WriteString("\n")
		}
		if view.ExtraTasks > 0 {
			b.WriteString(fmt.Sprintf("And %d more tasks with updates.\n\n", view.ExtraTasks))
		}
	}
	b.WriteString("Open Taskflow: ")
	b.WriteString(view.CTAURL)
	b.WriteString("\n\nYou are receiving this daily summary because you are an active member of this Taskflow workspace.\n")
	return b.String()
}

func digestEmailHTML(input DigestInput, reminders []Reminder, updates []Update) string {
	view := buildDigestEmailView(input, reminders, updates)
	var buf bytes.Buffer
	if err := digestEmailTemplate.Execute(&buf, view); err != nil {
		// Static template, so this is only reachable if the template itself is
		// broken. Keep the email readable rather than sending an empty body.
		return "<!doctype html><html><body><pre>" + htmlpkg.EscapeString(digestEmailBody(input, reminders, updates)) + "</pre></body></html>"
	}
	return buf.String()
}

func buildDigestEmailView(input DigestInput, reminders []Reminder, updates []Update) digestEmailView {
	views := make([]digestEmailReminder, 0, len(reminders))
	for _, reminder := range reminders {
		views = append(views, buildDigestEmailReminder(reminder, input.Today))
	}
	groups, extra := emailUpdateGroups(updates)
	dateLabel := digestLongDate(input.Today)
	appURL := strings.TrimRight(strings.TrimSpace(input.AppURL), "/")
	view := digestEmailView{
		Preheader:     digestPreheader(len(views), len(groups), extra, dateLabel),
		DateLabel:     dateLabel,
		UserName:      strings.TrimSpace(input.UserName),
		Reminders:     views,
		Updates:       groups,
		ReminderCount: len(views),
		UpdateCount:   len(updates),
		ExtraTasks:    extra,
		CTAURL:        appURL + DigestHref,
	}
	return view
}

func digestPreheader(reminders, updates, extra int, dateLabel string) string {
	parts := make([]string, 0, 2)
	if reminders > 0 {
		parts = append(parts, fmt.Sprintf("%d due soon or overdue", reminders))
	}
	if updates > 0 {
		label := "task updates"
		if updates == 1 && extra == 0 {
			label = "task update"
		}
		parts = append(parts, fmt.Sprintf("%d %s", updates+extra, label))
	}
	if len(parts) == 0 {
		return "Your Taskflow daily summary for " + dateLabel
	}
	return strings.Join(parts, ", ") + " for " + dateLabel
}

func buildDigestEmailReminder(reminder Reminder, today string) digestEmailReminder {
	title := strings.TrimSpace(reminder.TaskTitle)
	if title == "" {
		title = untitledTask
	}
	board := strings.TrimSpace(reminder.BoardName)
	view := digestEmailReminder{Title: title, Board: board}

	dueTime, dueErr := time.Parse(digestDateLayout, strings.TrimSpace(reminder.DueDate))
	todayTime, todayErr := time.Parse(digestDateLayout, strings.TrimSpace(today))
	if dueErr != nil || todayErr != nil {
		status := ReminderLabel(reminder.DueDate, today)
		view.Badge = status
		view.BadgeBG = "#F1F5F2"
		view.BadgeColor = "#3D4A44"
		view.Meta = board
		view.TextStatus = status
		return view
	}

	switch {
	case dueTime.Before(todayTime):
		dueLabel := digestDateLabel(dueTime, todayTime)
		view.Badge = "Overdue"
		view.BadgeBG = "#FEF3C7"
		view.BadgeColor = "#92400E"
		view.Meta = joinMeta(board, "Due "+dueLabel)
		view.TextStatus = "Overdue, due " + dueLabel
	case dueTime.Equal(todayTime):
		view.Badge = "Due today"
		view.BadgeBG = "#FFEDD5"
		view.BadgeColor = "#9A3412"
		view.Meta = board
		view.TextStatus = "Due today"
	case dueTime.Equal(todayTime.AddDate(0, 0, 1)):
		view.Badge = "Due tomorrow"
		view.BadgeBG = "#CCFBF1"
		view.BadgeColor = "#0F766E"
		view.Meta = board
		view.TextStatus = "Due tomorrow"
	default:
		status := ReminderLabel(reminder.DueDate, today)
		view.Badge = status
		view.BadgeBG = "#F1F5F2"
		view.BadgeColor = "#3D4A44"
		view.Meta = board
		view.TextStatus = status
	}
	return view
}

func emailUpdateGroups(updates []Update) ([]digestEmailUpdate, int) {
	shown := updates
	extra := 0
	if len(shown) > maxDigestUpdateTasks {
		extra = len(shown) - maxDigestUpdateTasks
		shown = shown[:maxDigestUpdateTasks]
	}
	groups := make([]digestEmailUpdate, 0, len(shown))
	for _, update := range shown {
		lines := emailChangeLines(update.Lines)
		if len(lines) == 0 {
			continue
		}
		more := 0
		if len(lines) > maxDigestLinesPerTask {
			more = len(lines) - (maxDigestLinesPerTask - 1)
			lines = lines[:maxDigestLinesPerTask-1]
		}
		groups = append(groups, digestEmailUpdate{
			Title: taskTitleOrFallback(update.TaskTitle),
			Board: strings.TrimSpace(update.BoardName),
			Lines: lines,
			More:  more,
		})
	}
	return groups, extra
}

func emailChangeLines(lines []string) []string {
	out := make([]string, 0, len(lines))
	seen := make(map[string]bool, len(lines))
	for _, line := range lines {
		line = emailChangeLine(line)
		if line == "" || seen[line] {
			continue
		}
		seen[line] = true
		out = append(out, line)
	}
	return out
}

// emailChangeLine rewrites the compact in-app phrases into clean email copy.
// In-app notifications keep the original wording; only the digest email uses
// these sentence-style lines.
func emailChangeLine(line string) string {
	line = strings.TrimSpace(line)
	if line == "" {
		return ""
	}
	switch {
	case line == "assigned you to this task":
		return "Assigned to you"
	case strings.HasSuffix(line, " assigned you to this task"):
		actor := strings.TrimSpace(strings.TrimSuffix(line, " assigned you to this task"))
		if actor == "" {
			return "Assigned to you"
		}
		return "Assigned to you by " + actor
	case strings.HasPrefix(line, "moved this task from "):
		return "Moved from " + strings.TrimPrefix(line, "moved this task from ")
	case strings.HasPrefix(line, "set priority to "):
		return "Priority set to " + strings.TrimPrefix(line, "set priority to ")
	case strings.HasPrefix(line, "set the due date to "):
		return "Due date set to " + strings.TrimPrefix(line, "set the due date to ")
	case line == "removed the due date":
		return "Due date removed"
	case line == "changed the title":
		return "Title changed"
	case line == "updated the description":
		return "Description updated"
	case line == "moved this task to another board":
		return "Moved to another board"
	case strings.HasPrefix(line, "commented: "):
		return "Comment: " + strings.TrimPrefix(line, "commented: ")
	case strings.HasPrefix(line, "replied: "):
		return "Reply: " + strings.TrimPrefix(line, "replied: ")
	default:
		return upperFirst(line)
	}
}

func taskTitleOrFallback(title string) string {
	if title = strings.TrimSpace(title); title != "" {
		return title
	}
	return untitledTask
}

func joinMeta(parts ...string) string {
	kept := make([]string, 0, len(parts))
	for _, part := range parts {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			kept = append(kept, trimmed)
		}
	}
	return strings.Join(kept, " · ")
}

func digestLongDate(today string) string {
	today = strings.TrimSpace(today)
	parsed, err := time.Parse(digestDateLayout, today)
	if err != nil {
		if today != "" {
			return today
		}
		return "today"
	}
	return parsed.Format("Monday, January 2, 2006")
}

func upperFirst(value string) string {
	runes := []rune(value)
	if len(runes) == 0 {
		return value
	}
	if runes[0] >= 'a' && runes[0] <= 'z' {
		runes[0] = runes[0] - ('a' - 'A')
	}
	return string(runes)
}
