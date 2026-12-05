package worker

import (
	"encoding/json"
	"strings"
	"testing"

	"github.com/davidk4leido5/taskflow-api/internal/notification"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

// TestValidBatchEmailAcceptsBoardInvitation covers the board invitation that
// the API writes directly: after the queue round trip it has no task id, so
// the board id must satisfy the batch email scope.
func TestValidBatchEmailAcceptsBoardInvitation(t *testing.T) {
	job := notification.EmailJob{
		Kind:       notification.KindNotificationBatch,
		BatchID:    "batch-1",
		UserID:     "user-1",
		To:         "bob@example.com",
		Subject:    "You were added to Website Refresh",
		BoardID:    "board-1",
		Lines:      []string{"Morgan Lee added you to Website Refresh"},
		EventCount: 1,
	}
	envelope, err := json.Marshal(job)
	if err != nil {
		t.Fatal(err)
	}
	var queued notification.EmailJob
	if err := json.Unmarshal(envelope, &queued); err != nil {
		t.Fatal(err)
	}
	if queued.TaskID != "" {
		t.Fatalf("board invitation must not carry a task id: %q", queued.TaskID)
	}
	if !validBatchEmail(queued) {
		t.Fatal("board invitation envelope must be valid without a task id")
	}

	body := notification.EmailBody(job, "http://localhost:5173/")
	for _, want := range []string{
		"You were added to Website Refresh:",
		"- Morgan Lee added you to Website Refresh",
		"View board: http://localhost:5173/boards/board-1",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("email body missing %q:\n%s", want, body)
		}
	}
	if strings.Contains(body, "tasks/") {
		t.Fatalf("board invitation email must not link a task:\n%s", body)
	}
}

// TestValidBatchEmailAcceptsTaskBatch keeps the existing task-scoped batch
// envelope valid after adding the board-only scope.
func TestValidBatchEmailAcceptsTaskBatch(t *testing.T) {
	job := notification.EmailJob{
		Kind: notification.KindNotificationBatch, BatchID: "batch-1",
		To: "bob@example.com", TaskID: "task-1", BoardID: "board-1",
	}
	if !validBatchEmail(job) {
		t.Fatal("task batch envelope should stay valid")
	}
}

func TestValidBatchEmailRejectsIncompleteEnvelopes(t *testing.T) {
	cases := []struct {
		name string
		job  notification.EmailJob
	}{
		{"missing batch id", notification.EmailJob{To: "bob@example.com", TaskID: "task-1"}},
		{"missing recipient", notification.EmailJob{BatchID: "batch-1", TaskID: "task-1"}},
		{"missing task and board", notification.EmailJob{BatchID: "batch-1", To: "bob@example.com"}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if validBatchEmail(tc.job) {
				t.Fatalf("envelope should be invalid: %#v", tc.job)
			}
		})
	}
}

// TestEmptyNotificationBatchIsWarned pins the zero-recipient flush behavior:
// events consumed with no notification or email must be logged, not silently
// dropped. Personal-board discards and normal flushes stay quiet.
func TestEmptyNotificationBatchIsWarned(t *testing.T) {
	cases := []struct {
		name   string
		result store.NotificationFlushResult
		want   bool
	}{
		{"zero recipients", store.NotificationFlushResult{TaskID: "task-1", BoardID: "board-1", Events: 4}, true},
		{"assignee removed by the last assignment", store.NotificationFlushResult{TaskID: "task-1", BoardID: "board-1", Events: 2}, true},
		{"recipients without copy", store.NotificationFlushResult{TaskID: "task-1", Events: 4, Recipients: 2}, true},
		{"notifications written", store.NotificationFlushResult{Events: 4, Recipients: 1, Notifications: 1}, false},
		{"email only", store.NotificationFlushResult{Events: 4, Emails: 1}, false},
		{"discarded personal board", store.NotificationFlushResult{Events: 4, Discarded: true}, false},
		{"nothing flushed", store.NotificationFlushResult{}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := emptyNotificationBatch(tc.result); got != tc.want {
				t.Fatalf("emptyNotificationBatch(%#v) = %v, want %v", tc.result, got, tc.want)
			}
		})
	}
}
