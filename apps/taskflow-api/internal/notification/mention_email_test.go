package notification

import (
	"encoding/json"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestCommentMentionEnvelopeJSON(t *testing.T) {
	if KindCommentMention != "comment.mention" {
		t.Fatalf("KindCommentMention = %q", KindCommentMention)
	}

	job := EmailJob{
		Kind:        KindCommentMention,
		BatchID:     "mention-1",
		UserID:      "user-2",
		To:          "bob@example.com",
		Subject:     "Maya mentioned you on Ship it",
		TaskID:      "task-1",
		BoardID:     "board-1",
		TaskTitle:   "Ship it",
		ActorName:   "Maya",
		BoardName:   "Website Refresh",
		CommentText: "Can you take a look?",
	}
	encoded, err := json.Marshal(job)
	if err != nil {
		t.Fatal(err)
	}
	var fields map[string]json.RawMessage
	if err := json.Unmarshal(encoded, &fields); err != nil {
		t.Fatal(err)
	}
	// Existing batch envelope keys stay untouched; the mention-only fields use
	// the agreed camelCase names.
	for _, key := range []string{
		"kind", "batchId", "userId", "to", "subject", "taskId", "boardId",
		"taskTitle", "lines", "eventCount", "actorName", "boardName", "commentText",
	} {
		if _, ok := fields[key]; !ok {
			t.Fatalf("mention envelope missing JSON key %q: %s", key, encoded)
		}
	}

	var decoded EmailJob
	if err := json.Unmarshal(encoded, &decoded); err != nil {
		t.Fatal(err)
	}
	if decoded.Kind != KindCommentMention || decoded.ActorName != "Maya" ||
		decoded.BoardName != "Website Refresh" || decoded.CommentText != "Can you take a look?" {
		t.Fatalf("decoded mention job = %#v", decoded)
	}

	batch := EmailJob{
		Kind: KindNotificationBatch, BatchID: "batch-1", To: "bob@example.com",
		Subject: "2 updates on Ship it", TaskID: "task-1", BoardID: "board-1",
		TaskTitle: "Ship it", Lines: []string{"moved this task"}, EventCount: 1,
	}
	batchJSON, err := json.Marshal(batch)
	if err != nil {
		t.Fatal(err)
	}
	for _, key := range []string{"\"actorName\"", "\"boardName\"", "\"commentText\""} {
		if strings.Contains(string(batchJSON), key) {
			t.Fatalf("batch envelope must omit %s: %s", key, batchJSON)
		}
	}
}

func TestMentionSubject(t *testing.T) {
	cases := []struct {
		name  string
		actor string
		task  string
		want  string
	}{
		{"full", "Maya", "Ship it", "Maya mentioned you on Ship it"},
		{"trims whitespace", "  Maya ", "\tShip it\n", "Maya mentioned you on Ship it"},
		{"blank actor falls back", "", "Ship it", "A teammate mentioned you on Ship it"},
		{"blank task falls back", "Maya", "   ", "Maya mentioned you on this task"},
		{"blank both fall back", " ", "", "A teammate mentioned you on this task"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := MentionSubject(tc.actor, tc.task); got != tc.want {
				t.Fatalf("MentionSubject(%q, %q) = %q, want %q", tc.actor, tc.task, got, tc.want)
			}
		})
	}
}

func TestMentionEmailBodyIncludesCommentAndTaskLink(t *testing.T) {
	comment := "Line one\nLine two\n\nLine three @Alex"
	job := EmailJob{
		Kind:        KindCommentMention,
		ActorName:   "Maya",
		BoardName:   "Website Refresh",
		TaskTitle:   "Ship it",
		CommentText: comment,
		BoardID:     "board-1",
		TaskID:      "task-1",
	}
	body := MentionEmailBody(job, "http://localhost:5173/")
	for _, want := range []string{
		"Maya mentioned you in a comment on Ship it in the Website Refresh board.",
		comment,
		"View task: http://localhost:5173/boards/board-1/tasks/task-1",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("mention body missing %q:\n%s", want, body)
		}
	}
	if !strings.HasSuffix(body, "http://localhost:5173/boards/board-1/tasks/task-1\n") {
		t.Fatalf("mention body must end with the task link:\n%s", body)
	}
	if strings.Contains(body, "Updates on") {
		t.Fatalf("mention body must not use digest wording:\n%s", body)
	}
	if strings.Contains(body, "<") || strings.Contains(body, ">") {
		t.Fatalf("mention body must be plain text without HTML:\n%s", body)
	}
}

func TestMentionEmailBodyFallbacksAndTrailingSlash(t *testing.T) {
	job := EmailJob{
		CommentText: "Looks good to me",
		BoardID:     "board-2",
		TaskID:      "task-2",
	}
	body := MentionEmailBody(job, "https://taskflow.example/")
	for _, want := range []string{
		"A teammate mentioned you in a comment on this task.",
		"Looks good to me",
		"View task: https://taskflow.example/boards/board-2/tasks/task-2",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("fallback mention body missing %q:\n%s", want, body)
		}
	}
	if strings.Contains(body, " board.") || strings.Contains(body, "//boards/") {
		t.Fatalf("fallback mention body rendered an empty board or double slash:\n%s", body)
	}
}

func TestMentionEmailBodyPreservesFullLongComment(t *testing.T) {
	comment := "First line\n" + strings.Repeat("x", 5000) + "\nLast line"
	job := EmailJob{
		ActorName:   "Maya",
		TaskTitle:   "Ship it",
		CommentText: comment,
		BoardID:     "board-1",
		TaskID:      "task-1",
	}
	body := MentionEmailBody(job, "https://taskflow.example")
	parts := strings.SplitN(strings.TrimSuffix(body, "\n"), "\n\n", 3)
	if len(parts) != 3 {
		t.Fatalf("mention body should have intro, comment, and link sections:\n%s", body)
	}
	renderedComment := parts[1]
	if !strings.HasPrefix(renderedComment, "First line\n") {
		t.Fatalf("comment line breaks were not preserved: %q", renderedComment[:40])
	}
	if !strings.Contains(renderedComment, "Last line") {
		t.Fatal("a comment within the API limit must not be truncated")
	}
	if strings.HasSuffix(renderedComment, "...") {
		t.Fatal("full comment must not be ellipsized")
	}
	if got := utf8.RuneCountInString(renderedComment); got != utf8.RuneCountInString(comment) {
		t.Fatalf("comment rune length = %d, want %d", got, utf8.RuneCountInString(comment))
	}
}

func TestMentionEmailBodyCapsByRunesNotBytes(t *testing.T) {
	comment := strings.Repeat("\u00e9", 21000)
	body := MentionEmailBody(EmailJob{
		CommentText: comment,
		BoardID:     "board-1",
		TaskID:      "task-1",
	}, "https://taskflow.example")
	parts := strings.SplitN(strings.TrimSuffix(body, "\n"), "\n\n", 3)
	if len(parts) != 3 {
		t.Fatalf("mention body should have intro, comment, and link sections:\n%s", body)
	}
	renderedComment := parts[1]
	if got := utf8.RuneCountInString(renderedComment); got != 20000 {
		t.Fatalf("capped comment rune length = %d, want 20000", got)
	}
	if len(renderedComment) <= 20000 {
		t.Fatalf("multibyte comment should exceed 20000 bytes when capped by runes: %d", len(renderedComment))
	}
	if !utf8.ValidString(body) {
		t.Fatal("capping must not split a multibyte rune")
	}
}
