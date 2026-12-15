package api

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/model"
)

func TestParseMarkTaskReadRequest(t *testing.T) {
	commentID := "11111111-1111-4111-8111-111111111111"
	cases := []struct {
		name    string
		body    string
		want    string
		wantErr bool
	}{
		{name: "empty body marks latest", body: "", want: ""},
		{name: "empty object marks latest", body: "{}", want: ""},
		{name: "empty lastCommentId marks latest", body: `{"lastCommentId":""}`, want: ""},
		{name: "blank lastCommentId marks latest", body: `{"lastCommentId":"   "}`, want: ""},
		{name: "null lastCommentId marks latest", body: `{"lastCommentId":null}`, want: ""},
		{name: "keeps comment id", body: `{"lastCommentId":"` + commentID + `"}`, want: commentID},
		{name: "trims comment id", body: `{"lastCommentId":"  ` + commentID + `  "}`, want: commentID},
		{name: "malformed json", body: "{", wantErr: true},
		{name: "non-string comment id", body: `{"lastCommentId":123}`, wantErr: true},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			r := httptest.NewRequest(http.MethodPost, "/api/tasks/example/read", strings.NewReader(tc.body))
			got, err := parseMarkTaskReadRequest(r)
			if tc.wantErr {
				if err == nil {
					t.Fatalf("parseMarkTaskReadRequest(%q) = %q, want error", tc.body, got)
				}
				return
			}
			if err != nil {
				t.Fatalf("parseMarkTaskReadRequest(%q) error: %v", tc.body, err)
			}
			if got != tc.want {
				t.Fatalf("parseMarkTaskReadRequest(%q) = %q, want %q", tc.body, got, tc.want)
			}
		})
	}

	// A request built with no body at all must behave like an empty body.
	r := httptest.NewRequest(http.MethodPost, "/api/tasks/example/read", nil)
	if got, err := parseMarkTaskReadRequest(r); err != nil || got != "" {
		t.Fatalf("parseMarkTaskReadRequest(nil body) = %q, %v; want empty, nil", got, err)
	}
}

func TestApplyTaskUnreadFlags(t *testing.T) {
	tasks := []model.Task{
		{ID: "unread"},
		{ID: "read", HasUnreadComments: true},
		{ID: "missing"},
	}
	applyTaskUnreadFlags(tasks, map[string]bool{"unread": true, "read": false})
	if !tasks[0].HasUnreadComments {
		t.Fatal("task in the unread set must be flagged unread")
	}
	if tasks[1].HasUnreadComments {
		t.Fatal("task listed as read must clear the flag")
	}
	if tasks[2].HasUnreadComments {
		t.Fatal("task without an unread entry must not be flagged unread")
	}
}

func TestUnreadCursorJSONContract(t *testing.T) {
	taskPayload, err := json.Marshal(model.Task{ID: "task"})
	if err != nil {
		t.Fatal(err)
	}
	var task map[string]any
	if err := json.Unmarshal(taskPayload, &task); err != nil {
		t.Fatal(err)
	}
	if value, ok := task["hasUnreadComments"]; !ok || value != false {
		t.Fatalf("task JSON hasUnreadComments = %v (present=%v), want false", value, ok)
	}

	commentPayload, err := json.Marshal(model.TaskComment{ID: "comment", Seq: 42})
	if err != nil {
		t.Fatal(err)
	}
	var comment map[string]any
	if err := json.Unmarshal(commentPayload, &comment); err != nil {
		t.Fatal(err)
	}
	if comment["seq"] != float64(42) {
		t.Fatalf("comment JSON seq = %v, want 42", comment["seq"])
	}

	readAt := time.Date(2026, 12, 15, 10, 0, 0, 0, time.UTC)
	threadPayload, err := json.Marshal(model.CommentThread{LastReadAt: &readAt, LastReadSeq: 7})
	if err != nil {
		t.Fatal(err)
	}
	var thread map[string]any
	if err := json.Unmarshal(threadPayload, &thread); err != nil {
		t.Fatal(err)
	}
	if thread["lastReadSeq"] != float64(7) {
		t.Fatalf("thread JSON lastReadSeq = %v, want 7", thread["lastReadSeq"])
	}
	if _, ok := thread["lastReadAt"]; !ok {
		t.Fatal("thread JSON must keep lastReadAt")
	}

	// A zero cursor must still be present so clients can compare seq values.
	emptyThreadPayload, err := json.Marshal(model.CommentThread{})
	if err != nil {
		t.Fatal(err)
	}
	var emptyThread map[string]any
	if err := json.Unmarshal(emptyThreadPayload, &emptyThread); err != nil {
		t.Fatal(err)
	}
	if value, ok := emptyThread["lastReadSeq"]; !ok || value != float64(0) {
		t.Fatalf("empty thread JSON lastReadSeq = %v (present=%v), want 0", value, ok)
	}
}
