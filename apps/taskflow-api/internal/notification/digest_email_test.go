package notification

import (
	"strings"
	"testing"
	"time"
)

func TestDigestEmailGroupsUpdatesAndReadsCleanly(t *testing.T) {
	digest, ok := BuildDigest(DigestInput{
		UserName: "Maya",
		Today:    "2026-12-15",
		AppURL:   "https://app.example.com/",
		Reminders: []Reminder{
			{TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh", DueDate: "2026-12-15"},
		},
		Updates: []Update{
			{
				TaskID: "t1", TaskTitle: "Ship it", BoardName: "Website Refresh",
				LatestAt: time.Date(2026, 12, 15, 9, 0, 0, 0, time.UTC),
				Lines:    []string{"Demo assigned you to this task", "set priority to High", "set the due date to Dec 18, 2026"},
			},
			{
				TaskID: "t2", TaskTitle: "Review copy", BoardName: "Website Refresh",
				LatestAt: time.Date(2026, 12, 15, 8, 0, 0, 0, time.UTC),
				Lines:    []string{"commented: Ready for review", "attached \"copy.pdf\""},
			},
		},
	})
	if !ok {
		t.Fatal("digest must build")
	}

	for _, want := range []string{
		"Ship it\nWebsite Refresh\n- Assigned to you by Demo\n- Priority set to High\n- Due date set to Dec 18, 2026",
		"Review copy\nWebsite Refresh\n- Comment: Ready for review\n- Attached \"copy.pdf\"",
	} {
		if !strings.Contains(digest.EmailBody, want) {
			t.Fatalf("email body missing grouped block %q:\n%s", want, digest.EmailBody)
		}
	}
	for _, old := range []string{
		"Ship it (Website Refresh):",
		"Review copy (Website Refresh):",
		"Demo assigned you to this task",
		"- Priority set to High\n- Priority set to High",
	} {
		if strings.Contains(digest.EmailBody, old) {
			t.Fatalf("email body should not repeat %q:\n%s", old, digest.EmailBody)
		}
	}

	for _, want := range []string{
		"<!doctype html>",
		"Your daily summary",
		"Hi Maya, here is what needs your attention today.",
		"Due soon &amp; overdue",
		"Updates to your tasks",
		"Assigned to you by Demo",
		"Priority set to High",
		"Due today",
		"Review copy",
		"Comment: Ready for review",
		"href=\"https://app.example.com/my-tasks\"",
		">Open Taskflow</a>",
	} {
		if !strings.Contains(digest.EmailHTML, want) {
			t.Fatalf("email HTML missing %q:\n%s", want, digest.EmailHTML)
		}
	}
	if strings.Contains(digest.EmailHTML, "Ship it (Website Refresh)") {
		t.Fatalf("email HTML should not repeat the task reference per line:\n%s", digest.EmailHTML)
	}
}

func TestDigestEmailEscapesUserContent(t *testing.T) {
	digest, ok := BuildDigest(DigestInput{
		UserName: "<b>Maya</b>",
		Today:    "2026-12-15",
		AppURL:   "https://app.example.com",
		Reminders: []Reminder{
			{TaskID: "t1", TaskTitle: "<script>alert(1)</script> & go", BoardName: "R&D", DueDate: "2026-12-15"},
		},
	})
	if !ok {
		t.Fatal("digest must build")
	}
	for _, raw := range []string{"<script>alert(1)</script>", "<b>Maya</b>", "R&D"} {
		if strings.Contains(digest.EmailHTML, raw) {
			t.Fatalf("email HTML did not escape %q:\n%s", raw, digest.EmailHTML)
		}
	}
	for _, escaped := range []string{"&lt;script&gt;alert(1)&lt;/script&gt; &amp; go", "&lt;b&gt;Maya&lt;/b&gt;", "R&amp;D"} {
		if !strings.Contains(digest.EmailHTML, escaped) {
			t.Fatalf("email HTML missing escaped %q:\n%s", escaped, digest.EmailHTML)
		}
	}
}

func TestDigestEmailCapsOverflow(t *testing.T) {
	base := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	updates := []Update{{
		TaskID: "first", TaskTitle: "First task", BoardName: "Ops", LatestAt: base,
		Lines: []string{"one", "two", "three", "four", "five"},
	}}
	for i := 0; i < 9; i++ {
		updates = append(updates, Update{
			TaskID: "task-" + string(rune('a'+i)), TaskTitle: "Task " + string(rune('A'+i)), BoardName: "Ops",
			LatestAt: base.Add(-time.Duration(i+1) * time.Minute),
			Lines:    []string{"set priority to High"},
		})
	}
	digest, ok := BuildDigest(DigestInput{Today: "2026-12-15", AppURL: "https://app.example.com", Updates: updates})
	if !ok {
		t.Fatal("digest must build")
	}
	for _, want := range []string{"And 3 more changes", "And 2 more tasks with updates."} {
		if !strings.Contains(digest.EmailHTML, want) {
			t.Fatalf("email HTML missing cap copy %q:\n%s", want, digest.EmailHTML)
		}
		if !strings.Contains(digest.EmailBody, want) {
			t.Fatalf("email body missing cap copy %q:\n%s", want, digest.EmailBody)
		}
	}
}

func TestEmailChangeLine(t *testing.T) {
	cases := map[string]string{
		"Demo assigned you to this task":            "Assigned to you by Demo",
		"assigned you to this task":                 "Assigned to you",
		"moved this task from To Do to In Progress": "Moved from To Do to In Progress",
		"set priority to High":                      "Priority set to High",
		"set the due date to Dec 18, 2026":          "Due date set to Dec 18, 2026",
		"removed the due date":                      "Due date removed",
		"changed the title":                         "Title changed",
		"updated the description":                   "Description updated",
		"moved this task to another board":          "Moved to another board",
		"commented: hello":                          "Comment: hello",
		"replied: thanks":                           "Reply: thanks",
		"attached \"spec.pdf\"":                     "Attached \"spec.pdf\"",
		"  ":                                        "",
	}
	for input, want := range cases {
		if got := emailChangeLine(input); got != want {
			t.Fatalf("emailChangeLine(%q) = %q, want %q", input, got, want)
		}
	}
}
