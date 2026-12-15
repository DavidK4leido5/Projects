package notification

import (
	"strings"
	"testing"
	"time"
)

func TestReminderLabel(t *testing.T) {
	cases := []struct {
		name  string
		due   string
		today string
		want  string
	}{
		{"overdue same year", "2026-12-14", "2026-12-15", "Overdue (Dec 14)"},
		{"overdue previous year", "2025-12-31", "2026-01-01", "Overdue (Dec 31, 2025)"},
		{"due today", "2026-12-15", "2026-12-15", "Due today"},
		{"due tomorrow", "2026-12-16", "2026-12-15", "Due tomorrow"},
		{"due tomorrow across year", "2027-01-01", "2026-12-31", "Due tomorrow"},
		{"blank due date", "", "2026-12-15", "Due"},
		{"non-date fallback", "next week", "2026-12-15", "Due (next week)"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := ReminderLabel(tc.due, tc.today); got != tc.want {
				t.Fatalf("ReminderLabel(%q, %q) = %q, want %q", tc.due, tc.today, got, tc.want)
			}
		})
	}
}

func TestBuildDigestEmpty(t *testing.T) {
	if _, ok := BuildDigest(DigestInput{Today: "2026-12-15"}); ok {
		t.Fatal("empty digest must not be built")
	}
	if _, ok := BuildDigest(DigestInput{Today: "2026-12-15", Reminders: []Reminder{{}}}); ok {
		t.Fatal("zero-value reminder must not create a digest")
	}
	if _, ok := BuildDigest(DigestInput{
		Today:   "2026-12-15",
		Updates: []Update{{TaskID: "task-1", TaskTitle: "Ship it", Lines: []string{"  ", ""}}},
	}); ok {
		t.Fatal("update with only blank lines must not create a digest")
	}
}

func TestBuildDigestRemindersOnly(t *testing.T) {
	digest, ok := BuildDigest(DigestInput{
		UserName: "Maya",
		Today:    "2026-12-15",
		AppURL:   "https://app.example.com/",
		Reminders: []Reminder{
			{TaskID: "t3", TaskTitle: "Draft agenda", BoardName: "", DueDate: "2026-12-16"},
			{TaskID: "t1", TaskTitle: "Finalize launch plan", BoardName: "Website Refresh", DueDate: "2026-12-14"},
			{TaskID: "t2", TaskTitle: "Review copy", BoardName: "Website Refresh", DueDate: "2026-12-15"},
		},
	})
	if !ok {
		t.Fatal("reminders must build a digest")
	}
	wantLines := []string{
		"Overdue (Dec 14): Finalize launch plan (Website Refresh)",
		"Due today: Review copy (Website Refresh)",
		"Due tomorrow: Draft agenda",
	}
	if got := strings.Join(digest.Lines, "\n"); got != strings.Join(wantLines, "\n") {
		t.Fatalf("lines = %q, want %q", got, strings.Join(wantLines, "\n"))
	}
	if digest.Title != "Daily summary: 3 due" {
		t.Fatalf("title = %q", digest.Title)
	}
	if digest.Subject != "Taskflow daily summary: 3 due" {
		t.Fatalf("subject = %q", digest.Subject)
	}
	if digest.Body != strings.Join(digest.Lines, "\n") {
		t.Fatalf("body must be joined lines: %q", digest.Body)
	}
	if digest.Href != "/my-tasks" {
		t.Fatalf("href = %q", digest.Href)
	}
	if digest.EventCount != 3 || digest.ReminderCount != 3 || digest.UpdateCount != 0 {
		t.Fatalf("counts = event %d reminder %d update %d", digest.EventCount, digest.ReminderCount, digest.UpdateCount)
	}
	if got := strings.Join(digest.Kinds, ","); got != "digest,reminder" {
		t.Fatalf("kinds = %q", got)
	}
	for _, want := range []string{
		"Hi Maya,",
		"Your daily summary for Tuesday, December 15, 2026.",
		"DUE SOON & OVERDUE",
		"Finalize launch plan\nWebsite Refresh · Overdue, due Dec 14",
		"Review copy\nWebsite Refresh · Due today",
		"Draft agenda\nDue tomorrow",
		"Open Taskflow: https://app.example.com/my-tasks",
	} {
		if !strings.Contains(digest.EmailBody, want) {
			t.Fatalf("email body missing %q:\n%s", want, digest.EmailBody)
		}
	}
	if strings.Contains(digest.EmailBody, "UPDATES TO YOUR TASKS") {
		t.Fatalf("reminders-only email must omit the updates section:\n%s", digest.EmailBody)
	}
	if !strings.Contains(digest.EmailHTML, "<html") || !strings.Contains(digest.EmailHTML, "Your daily summary") {
		t.Fatal("digest must include the branded HTML email")
	}
}

func TestBuildDigestUpdatesOnlyAndOrdering(t *testing.T) {
	base := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	digest, ok := BuildDigest(DigestInput{
		Today:  "2026-12-15",
		AppURL: "https://app.example.com",
		Updates: []Update{
			{TaskID: "a", TaskTitle: "Zeta", BoardName: "Ops", LatestAt: base, Lines: []string{"set priority to High"}},
			{TaskID: "b", TaskTitle: "Alpha", BoardName: "Ops", LatestAt: base, Lines: []string{"updated the description"}},
			{TaskID: "c", TaskTitle: "Beta", BoardName: "Website Refresh", LatestAt: base.Add(time.Hour), Lines: []string{"moved this task from To Do to In Progress"}},
		},
	})
	if !ok {
		t.Fatal("updates must build a digest")
	}
	if digest.Title != "Daily summary: 3 updates" {
		t.Fatalf("title = %q", digest.Title)
	}
	if digest.Subject != "Taskflow daily summary: 3 updates" {
		t.Fatalf("subject = %q", digest.Subject)
	}
	if got := strings.Join(digest.Kinds, ","); got != "digest,update" {
		t.Fatalf("kinds = %q", got)
	}
	wantLines := []string{
		"Beta (Website Refresh): moved this task from To Do to In Progress",
		"Alpha (Ops): updated the description",
		"Zeta (Ops): set priority to High",
	}
	if got := strings.Join(digest.Lines, "\n"); got != strings.Join(wantLines, "\n") {
		t.Fatalf("lines = %q, want %q", got, strings.Join(wantLines, "\n"))
	}
	if digest.EventCount != 3 || digest.UpdateCount != 3 || digest.ReminderCount != 0 {
		t.Fatalf("counts = event %d reminder %d update %d", digest.EventCount, digest.ReminderCount, digest.UpdateCount)
	}
	if !strings.Contains(digest.EmailBody, "UPDATES TO YOUR TASKS") {
		t.Fatalf("updates email missing section:\n%s", digest.EmailBody)
	}
	if strings.Contains(digest.EmailBody, "DUE SOON & OVERDUE") {
		t.Fatalf("updates-only email must omit the reminders section:\n%s", digest.EmailBody)
	}
	if !strings.Contains(digest.EmailBody, "Hi there,") {
		t.Fatalf("blank name must fall back to a generic greeting:\n%s", digest.EmailBody)
	}
	for _, want := range []string{
		"Beta\nWebsite Refresh\n- Moved from To Do to In Progress",
		"Alpha\nOps\n- Description updated",
		"Zeta\nOps\n- Priority set to High",
	} {
		if !strings.Contains(digest.EmailBody, want) {
			t.Fatalf("email body missing grouped block %q:\n%s", want, digest.EmailBody)
		}
	}
	for _, old := range []string{"Beta (Website Refresh):", "Alpha (Ops):", "Zeta (Ops):"} {
		if strings.Contains(digest.EmailBody, old) {
			t.Fatalf("email body still repeats the task reference %q:\n%s", old, digest.EmailBody)
		}
	}
}

func TestBuildDigestTitleAndKindsForBoth(t *testing.T) {
	digest, ok := BuildDigest(DigestInput{
		UserName: "Maya",
		Today:    "2026-12-15",
		AppURL:   "https://app.example.com",
		Reminders: []Reminder{
			{TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh", DueDate: "2026-12-15"},
			{TaskID: "t2", TaskTitle: "Review copy", BoardName: "Website Refresh", DueDate: "2026-12-16"},
		},
		Updates: []Update{
			{TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh", LatestAt: time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC), Lines: []string{"moved this task from To Do to In Progress"}},
			{TaskID: "t3", TaskTitle: "Draft agenda", BoardName: "Ops", LatestAt: time.Date(2026, 12, 15, 8, 0, 0, 0, time.UTC), Lines: []string{"commented: Can you take a look?"}},
			{TaskID: "t4", TaskTitle: "Budget", BoardName: "Ops", LatestAt: time.Date(2026, 12, 15, 7, 0, 0, 0, time.UTC), Lines: []string{"added label Design"}},
		},
	})
	if !ok {
		t.Fatal("combined digest must build")
	}
	if digest.Title != "Daily summary: 2 due, 3 updates" {
		t.Fatalf("title = %q", digest.Title)
	}
	if got := strings.Join(digest.Kinds, ","); got != "digest,update,reminder" {
		t.Fatalf("kinds = %q", got)
	}
	if digest.EventCount != 5 || digest.ReminderCount != 2 || digest.UpdateCount != 3 {
		t.Fatalf("counts = event %d reminder %d update %d", digest.EventCount, digest.ReminderCount, digest.UpdateCount)
	}
	// Reminder lines precede update lines.
	if !strings.HasPrefix(digest.Lines[0], "Due today: Ship it") {
		t.Fatalf("first line = %q, want reminder first", digest.Lines[0])
	}
	if !strings.Contains(digest.Body, "Due tomorrow: Review copy") || !strings.Contains(digest.Body, "Ship it (Website Refresh): moved this task") {
		t.Fatalf("body missing expected content:\n%s", digest.Body)
	}
	for _, want := range []string{
		"DUE SOON & OVERDUE",
		"UPDATES TO YOUR TASKS",
		"Ship it\nWebsite Refresh · Due today",
		"Ship it\nWebsite Refresh\n- Moved from To Do to In Progress",
		"Draft agenda\nOps\n- Comment: Can you take a look?",
	} {
		if !strings.Contains(digest.EmailBody, want) {
			t.Fatalf("email body missing %q:\n%s", want, digest.EmailBody)
		}
	}
	if digest.Subject != "Taskflow daily summary: 2 due, 3 updates" {
		t.Fatalf("subject = %q", digest.Subject)
	}
	payload := digest.Payload()
	if got := payload["href"]; got != "/my-tasks" {
		t.Fatalf("payload href = %#v", got)
	}
	if got := payload["eventCount"]; got != 5 {
		t.Fatalf("payload eventCount = %#v", got)
	}
	payloadLines, ok := payload["lines"].([]string)
	if !ok || strings.Join(payloadLines, "\n") != digest.Body {
		t.Fatalf("payload lines = %#v, want body lines", payload["lines"])
	}
}

func TestDigestUpdateLineCaps(t *testing.T) {
	base := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	longLines := []string{"one", "two", "three", "four", "five", " two "}
	updates := []Update{{TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh", LatestAt: base, Lines: longLines}}
	for i := 0; i < 9; i++ {
		updates = append(updates, Update{
			TaskID:    "extra-" + string(rune('a'+i)),
			TaskTitle: "Extra task " + string(rune('A'+i)),
			BoardName: "Ops",
			LatestAt:  base.Add(-time.Duration(i+1) * time.Minute),
			Lines:     []string{"set priority to High"},
		})
	}
	digest, ok := BuildDigest(DigestInput{Today: "2026-12-15", AppURL: "https://app.example.com", Updates: updates})
	if !ok {
		t.Fatal("digest must build")
	}
	if digest.UpdateCount != 10 || digest.EventCount != 10 || digest.Title != "Daily summary: 10 updates" {
		t.Fatalf("counts = update %d event %d title %q", digest.UpdateCount, digest.EventCount, digest.Title)
	}
	// First task: 3 lines max (2 changes + summary), then 7 more task lines,
	// then the extra-tasks summary. Total = 3 + 7 + 1 = 11.
	if len(digest.Lines) != 11 {
		t.Fatalf("got %d lines, want 11:\n%s", len(digest.Lines), strings.Join(digest.Lines, "\n"))
	}
	wantFirst := []string{
		"Ship it (Website Refresh): one",
		"Ship it (Website Refresh): two",
		"Ship it (Website Refresh): and 3 more changes",
	}
	for i, want := range wantFirst {
		if digest.Lines[i] != want {
			t.Fatalf("lines[%d] = %q, want %q (all: %#v)", i, digest.Lines[i], want, digest.Lines)
		}
	}
	if digest.Lines[len(digest.Lines)-1] != "and 2 more tasks with updates" {
		t.Fatalf("last line = %q", digest.Lines[len(digest.Lines)-1])
	}
	// Exactly three changes stay unsummarized.
	three, _ := BuildDigest(DigestInput{Today: "2026-12-15", Updates: []Update{{TaskID: "t1", TaskTitle: "Ship it", Lines: []string{"one", "two", "three"}}}})
	if len(three.Lines) != 3 || strings.Contains(strings.Join(three.Lines, "\n"), "more changes") {
		t.Fatalf("three changes must render in full: %#v", three.Lines)
	}
}
