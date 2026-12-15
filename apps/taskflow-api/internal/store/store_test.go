package store

import "testing"

func TestFormatDue(t *testing.T) {
	str := func(value string) *string { return &value }
	cases := []struct {
		name string
		in   *string
		want string
	}{
		{name: "nil", in: nil, want: ""},
		{name: "empty", in: str(""), want: ""},
		{name: "date", in: str("2026-01-02"), want: "Jan 2, 2026"},
		{name: "first of month", in: str("2026-03-01"), want: "Mar 1, 2026"},
		{name: "end of year", in: str("2026-12-31"), want: "Dec 31, 2026"},
	}
	for _, tc := range cases {
		if got := formatDue(tc.in); got != tc.want {
			t.Fatalf("%s: formatDue = %q, want %q", tc.name, got, tc.want)
		}
	}
}

func dueActivityLine(lines []activityLine) *activityLine {
	for i := range lines {
		if lines[i].Type == "task.due_changed" {
			return &lines[i]
		}
	}
	return nil
}

func TestDiffTaskActivityDueDate(t *testing.T) {
	str := func(value string) *string { return &value }
	base := taskSnapshot{Status: "todo", Priority: "medium"}

	set := base
	set.DueAt = str("2026-01-02")
	line := dueActivityLine(diffTaskActivity(base, set))
	if line == nil {
		t.Fatal("setting a due date should add a due change line")
	}
	if line.Text != "set the due date to Jan 2, 2026" {
		t.Fatalf("set text = %q", line.Text)
	}
	if line.Payload["from"] != "" || line.Payload["to"] != "Jan 2, 2026" {
		t.Fatalf("set payload = %#v", line.Payload)
	}

	if line := dueActivityLine(diffTaskActivity(set, set)); line != nil {
		t.Fatalf("unchanged due date should not add a line: %#v", line)
	}

	moved := base
	moved.DueAt = str("2026-01-03")
	line = dueActivityLine(diffTaskActivity(set, moved))
	if line == nil {
		t.Fatal("changing a due date should add a due change line")
	}
	if line.Payload["from"] != "Jan 2, 2026" || line.Payload["to"] != "Jan 3, 2026" {
		t.Fatalf("change payload = %#v", line.Payload)
	}

	line = dueActivityLine(diffTaskActivity(set, base))
	if line == nil {
		t.Fatal("clearing a due date should add a due change line")
	}
	if line.Text != "removed the due date" {
		t.Fatalf("clear text = %q", line.Text)
	}
	if line.Payload["from"] != "Jan 2, 2026" || line.Payload["to"] != "" {
		t.Fatalf("clear payload = %#v", line.Payload)
	}
}
