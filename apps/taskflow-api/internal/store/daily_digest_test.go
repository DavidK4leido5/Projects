package store

import (
	"testing"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

func sameStrings(got, want []string) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range want {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

func TestDigestNotificationLines(t *testing.T) {
	cases := []struct {
		name    string
		payload []byte
		body    string
		want    []string
	}{
		{
			name:    "payload lines win over body",
			payload: []byte(`{"lines":["moved this task"," commented: hi ",""]}`),
			body:    "ignored body",
			want:    []string{"moved this task", "commented: hi"},
		},
		{
			name:    "empty payload lines fall back to body",
			payload: []byte(`{"lines":[]}`),
			body:    "first\n\n second \n",
			want:    []string{"first", "second"},
		},
		{
			name:    "blank payload lines fall back to body",
			payload: []byte(`{"lines":["  "]}`),
			body:    "first",
			want:    []string{"first"},
		},
		{
			name: "missing payload uses body",
			body: "one\ntwo",
			want: []string{"one", "two"},
		},
		{
			name:    "malformed payload uses body",
			payload: []byte(`{`),
			body:    "one",
			want:    []string{"one"},
		},
		{
			name:    "wrong payload type uses body",
			payload: []byte(`{"lines":"one"}`),
			body:    "two",
			want:    []string{"two"},
		},
		{
			name:    "payload without lines uses body",
			payload: []byte(`{"taskTitle":"Ship it"}`),
			body:    "one\ntwo",
			want:    []string{"one", "two"},
		},
		{
			name: "nothing to show",
			body: " \n\t",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			got := digestNotificationLines(tc.payload, tc.body)
			if !sameStrings(got, tc.want) {
				t.Fatalf("digestNotificationLines(%s, %q) = %#v, want %#v", string(tc.payload), tc.body, got, tc.want)
			}
		})
	}
}

func TestGroupDigestUpdates(t *testing.T) {
	t10 := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	t09 := t10.Add(-time.Hour)
	t08 := t10.Add(-2 * time.Hour)
	rows := []digestUpdateRow{
		{
			TaskID:    "task-a",
			Lines:     []string{"moved this task from To Do to In Progress", "commented: Can you take a look?"},
			CreatedAt: t10,
		},
		{
			TaskID:    "task-b",
			TaskTitle: "Review copy",
			BoardName: "Website Refresh",
			Lines:     []string{"assigned you to this task"},
			CreatedAt: t09,
		},
		{
			TaskID:    "task-a",
			TaskTitle: "Ship it",
			BoardName: "Website Refresh",
			Lines:     []string{"set priority to High", "moved this task from To Do to In Progress"},
			CreatedAt: t08,
		},
		{TaskID: "", TaskTitle: "No task", Lines: []string{"ignored"}},
		{TaskID: "task-c", TaskTitle: "No content", Lines: nil},
	}
	updates := groupDigestUpdates(rows)
	if len(updates) != 2 {
		t.Fatalf("got %d updates, want 2: %#v", len(updates), updates)
	}
	a := updates[0]
	if a.TaskID != "task-a" || a.TaskTitle != "Ship it" || a.BoardName != "Website Refresh" {
		t.Fatalf("first update = %#v", a)
	}
	if !a.LatestAt.Equal(t10) {
		t.Fatalf("latest at = %v, want %v", a.LatestAt, t10)
	}
	wantA := []string{
		"moved this task from To Do to In Progress",
		"commented: Can you take a look?",
		"set priority to High",
	}
	if !sameStrings(a.Lines, wantA) {
		t.Fatalf("task-a lines = %#v, want %#v", a.Lines, wantA)
	}
	b := updates[1]
	if b.TaskID != "task-b" || b.TaskTitle != "Review copy" || b.BoardName != "Website Refresh" {
		t.Fatalf("second update = %#v", b)
	}
	if !b.LatestAt.Equal(t09) || !sameStrings(b.Lines, []string{"assigned you to this task"}) {
		t.Fatalf("second update = %#v", b)
	}
}

func TestGroupDigestUpdatesEmpty(t *testing.T) {
	if updates := groupDigestUpdates(nil); len(updates) != 0 {
		t.Fatalf("empty rows produced %#v", updates)
	}
	updates := groupDigestUpdates([]digestUpdateRow{{TaskID: "t1", TaskTitle: "Ship it"}})
	if len(updates) != 0 {
		t.Fatalf("row without lines produced %#v", updates)
	}
}

// The type is only referenced here to keep the import honest if the grouping
// helper's return type changes.
var _ []notification.Update
