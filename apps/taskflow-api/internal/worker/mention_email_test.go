package worker

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"strings"
	"testing"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
)

func validMentionJob() notification.EmailJob {
	return notification.EmailJob{
		Kind:        notification.KindCommentMention,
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
}

func TestValidMentionEmail(t *testing.T) {
	valid := validMentionJob()
	if !validMentionEmail(valid) {
		t.Fatal("complete mention job should be valid")
	}

	// Actor, board name, and subject are optional: the copy and subject fall
	// back when they are blank.
	optional := valid
	optional.Subject = ""
	optional.ActorName = ""
	optional.BoardName = ""
	if !validMentionEmail(optional) {
		t.Fatal("mention job without optional fields should be valid")
	}

	cases := []struct {
		name   string
		mutate func(*notification.EmailJob)
	}{
		{"missing batch id", func(j *notification.EmailJob) { j.BatchID = "" }},
		{"blank batch id", func(j *notification.EmailJob) { j.BatchID = "   " }},
		{"missing recipient", func(j *notification.EmailJob) { j.To = "" }},
		{"blank recipient", func(j *notification.EmailJob) { j.To = " " }},
		{"missing task id", func(j *notification.EmailJob) { j.TaskID = "" }},
		{"missing board id", func(j *notification.EmailJob) { j.BoardID = "" }},
		{"missing task title", func(j *notification.EmailJob) { j.TaskTitle = "" }},
		{"blank task title", func(j *notification.EmailJob) { j.TaskTitle = "\t" }},
		{"missing comment text", func(j *notification.EmailJob) { j.CommentText = "" }},
		{"blank comment text", func(j *notification.EmailJob) { j.CommentText = " \n\t " }},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			job := valid
			tc.mutate(&job)
			if validMentionEmail(job) {
				t.Fatalf("mention job should be invalid: %#v", job)
			}
		})
	}
}

func TestHandleEmailMessageDiscardsMalformedMentionJobs(t *testing.T) {
	worker := &Worker{logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	valid := validMentionJob()
	encode := func(mutate func(*notification.EmailJob)) []byte {
		job := valid
		if mutate != nil {
			mutate(&job)
		}
		encoded, err := json.Marshal(job)
		if err != nil {
			t.Fatal(err)
		}
		return encoded
	}

	cases := []struct {
		name string
		body []byte
	}{
		{"invalid json", []byte("{")},
		{"not an object", []byte("[]")},
		{"wrong field type", []byte("{\"kind\":\"comment.mention\",\"batchId\":42}")},
		{"kind only", []byte("{\"kind\":\"comment.mention\"}")},
		// A batch-valid scope must still be rejected as a mention unless the
		// mention fields are present: the mention branch runs before batch.
		{"batch valid scope without mention fields", []byte("{\"kind\":\"comment.mention\",\"batchId\":\"mention-1\",\"to\":\"bob@example.com\",\"taskId\":\"task-1\",\"boardId\":\"board-1\"}")},
		{"missing batch id", encode(func(j *notification.EmailJob) { j.BatchID = "" })},
		{"missing recipient", encode(func(j *notification.EmailJob) { j.To = "" })},
		{"missing task id", encode(func(j *notification.EmailJob) { j.TaskID = "" })},
		{"missing board id", encode(func(j *notification.EmailJob) { j.BoardID = "" })},
		{"missing task title", encode(func(j *notification.EmailJob) { j.TaskTitle = "" })},
		{"missing comment text", encode(func(j *notification.EmailJob) { j.CommentText = "" })},
		{"blank comment text", encode(func(j *notification.EmailJob) { j.CommentText = " \n\t " })},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if err := worker.handleEmailMessage(context.Background(), tc.body); err != nil {
				t.Fatalf("malformed mention job must be discarded without retry, got %v", err)
			}
		})
	}
}

func TestMentionEmailMessageUsesJobFieldsAndConfigURL(t *testing.T) {
	job := validMentionJob()
	appURL := "https://taskflow.example/"

	subject := mentionEmailSubject(job)
	if subject != job.Subject {
		t.Fatalf("mention subject = %q, want queued subject %q", subject, job.Subject)
	}
	message := mentionEmailMessage(job, subject, appURL)
	if message.To != job.To {
		t.Fatalf("message.To = %q, want %q", message.To, job.To)
	}
	if message.Subject != job.Subject {
		t.Fatalf("message.Subject = %q, want %q", message.Subject, job.Subject)
	}
	if message.Task != job.TaskTitle {
		t.Fatalf("message.Task = %q, want %q", message.Task, job.TaskTitle)
	}
	if message.IdempotencyKey != "mention-1:bob@example.com" {
		t.Fatalf("message.IdempotencyKey = %q", message.IdempotencyKey)
	}
	if message.Body != notification.MentionEmailBody(job, appURL) {
		t.Fatal("message body must come from notification.MentionEmailBody with the configured app URL")
	}
	for _, want := range []string{
		"Maya mentioned you in a comment on Ship it in the Website Refresh board.",
		"Can you take a look?",
		"View task: https://taskflow.example/boards/board-1/tasks/task-1",
	} {
		if !strings.Contains(message.Body, want) {
			t.Fatalf("mention message body missing %q:\n%s", want, message.Body)
		}
	}
	if strings.Contains(message.Body, "Updates on") {
		t.Fatalf("mention message must not fall back to digest wording:\n%s", message.Body)
	}

	fallback := job
	fallback.Subject = "  "
	fallback.ActorName = ""
	if got := mentionEmailSubject(fallback); got != "A teammate mentioned you on Ship it" {
		t.Fatalf("fallback mention subject = %q", got)
	}
	blankTask := fallback
	blankTask.TaskTitle = " "
	if got := mentionEmailSubject(blankTask); got != "A teammate mentioned you on this task" {
		t.Fatalf("blank task mention subject = %q", got)
	}
}
