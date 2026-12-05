package notification

import (
	"encoding/json"
	"strings"
	"testing"
)

func TestMentionIDsNormalizesAndDedupes(t *testing.T) {
	payload := map[string]any{
		"mentionIds": []any{"user-1", "user-2", "user-1", " "},
	}
	ids := MentionIDs(payload)
	if strings.Join(ids, ",") != "user-1,user-2" {
		t.Fatalf("mention ids = %#v", ids)
	}

	if ids := MentionIDs(map[string]any{"mentionIds": []string{"user-3"}}); len(ids) != 1 || ids[0] != "user-3" {
		t.Fatalf("string slice mention ids = %#v", ids)
	}
	if ids := MentionIDs(nil); len(ids) != 0 {
		t.Fatalf("nil payload mention ids = %#v", ids)
	}
}

func TestExcerptCollapsesAndCaps(t *testing.T) {
	if got := Excerpt("  hello   world \n again  ", 140); got != "hello world again" {
		t.Fatalf("excerpt = %q", got)
	}
	long := strings.Repeat("a", 200)
	got := Excerpt(long, 140)
	if len([]rune(got)) != 140 {
		t.Fatalf("excerpt rune length = %d", len([]rune(got)))
	}
	if !strings.HasSuffix(got, "...") {
		t.Fatalf("excerpt should be ellipsized: %q", got)
	}
}

func TestChangesDecodeFromJSONPayload(t *testing.T) {
	// Simulate what pgx produces after reading the jsonb column back.
	encoded, err := json.Marshal(UpdatePayload([]Change{
		{Type: "task.status_changed", From: "todo", To: "done"},
		{Type: "task.description_changed"},
	}))
	if err != nil {
		t.Fatal(err)
	}
	var payload map[string]any
	if err := json.Unmarshal(encoded, &payload); err != nil {
		t.Fatal(err)
	}
	changes := Changes(Event{Payload: payload})
	if len(changes) != 2 {
		t.Fatalf("changes = %#v", changes)
	}
	if changes[0].Type != "task.status_changed" || changes[0].From != "todo" || changes[0].To != "done" {
		t.Fatalf("change = %#v", changes[0])
	}
	if Changes(Event{Payload: map[string]any{}}) != nil {
		t.Fatal("missing changes should decode to nil")
	}
}

func TestEmailBodyHasBulletsAndTaskLink(t *testing.T) {
	job := EmailJob{
		Kind: KindNotificationBatch, BatchID: "batch-1", To: "bob@example.com",
		Subject: "2 updates on Ship it", TaskID: "task-1", BoardID: "board-1",
		TaskTitle: "Ship it", Lines: []string{"moved this task from To Do to Done", "added label Design"},
		EventCount: 2,
	}
	body := EmailBody(job, "http://localhost:5173/")
	for _, want := range []string{
		"Updates on Ship it:",
		"- moved this task from To Do to Done",
		"- added label Design",
		"View task: http://localhost:5173/boards/board-1/tasks/task-1",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %q:\n%s", want, body)
		}
	}
}

func TestBatchKindDefaultsToUpdate(t *testing.T) {
	if BatchKind(nil) != KindUpdate {
		t.Fatalf("empty batch kind = %q", BatchKind(nil))
	}
	if Kinds(nil) != nil && len(Kinds(nil)) != 0 {
		t.Fatalf("empty kinds = %#v", Kinds(nil))
	}
}
