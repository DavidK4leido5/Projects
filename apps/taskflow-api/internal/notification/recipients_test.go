package notification

import (
	"testing"
)

func TestResolveRecipientsAssigneesAndProjectManagers(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),
		testPerson("carol", pmRole, true, true),
		testPerson("dave", adminRole, true, true),
	)
	directory.AssigneeIDs = []string{"bob"}

	events := []Event{updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "done"})}
	recipients := recipientsByID(ResolveRecipients(events, directory))

	if len(recipients) != 2 {
		t.Fatalf("recipients = %#v, want assignee and project manager", recipients)
	}
	if _, ok := recipients["bob"]; !ok {
		t.Fatal("assignee bob should receive the update")
	}
	if _, ok := recipients["carol"]; !ok {
		t.Fatal("project manager carol should receive the update")
	}
	if _, ok := recipients["dave"]; ok {
		t.Fatal("admins must not be added broadly")
	}
	if _, ok := recipients["ana"]; ok {
		t.Fatal("the actor must be excluded")
	}
}

func TestResolveRecipientsCommentsExcludeProjectManagers(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),
		testPerson("carol", pmRole, true, true),
		testPerson("hank", userRole, true, true),
		testPerson("frank", adminRole, true, false),
		testPerson("grace", userRole, true, true),
	)
	directory.AssigneeIDs = []string{"bob"}
	directory.WatcherIDs = []string{"hank"}

	event := testEvent("e1", "ana", EventCommentAdded, CommentPayload("c1", "hello", []string{"frank"}, ""))
	event.ParentAuthorID = "grace"
	recipients := recipientsByID(ResolveRecipients([]Event{event}, directory))

	if len(recipients) != 4 {
		t.Fatalf("recipients = %#v, want assignee, watcher, mentioned admin, parent author", recipients)
	}
	for _, userID := range []string{"bob", "hank", "frank", "grace"} {
		if _, ok := recipients[userID]; !ok {
			t.Fatalf("%s should receive the comment batch", userID)
		}
	}
	if _, ok := recipients["carol"]; ok {
		t.Fatal("project managers never receive comment batches")
	}
	if !recipients["frank"].Mentioned {
		t.Fatal("mentioned admin should be flagged as mentioned")
	}
	if !recipients["grace"].ParentAuthor {
		t.Fatal("parent comment author should be flagged")
	}
}

func TestResolveRecipientsFiltersInactiveStaleAndRemoved(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),
		testPerson("hank", userRole, false, true),
		testPerson("stale", userRole, true, false),
		testPerson("carol", pmRole, true, true),
	)
	directory.AssigneeIDs = []string{"bob", "stale"}
	directory.WatcherIDs = []string{"hank"}

	assignment := testEvent("e1", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, []string{"carol"}))
	comment := testEvent("e2", "ana", EventCommentAdded, CommentPayload("c1", "hi", nil, ""))
	recipients := recipientsByID(ResolveRecipients([]Event{assignment, comment}, directory))

	if len(recipients) != 1 {
		t.Fatalf("recipients = %#v, want only bob", recipients)
	}
	if _, ok := recipients["bob"]; !ok {
		t.Fatal("active board assignee bob should receive the batch")
	}
	for _, excluded := range []string{"hank", "stale", "carol"} {
		if _, ok := recipients[excluded]; ok {
			t.Fatalf("%s must be excluded (inactive, non-board, or removed)", excluded)
		}
	}
}

func TestResolveRecipientsSelfActionExclusion(t *testing.T) {
	directory := testDirectory(testPerson("ana", userRole, true, true))
	directory.AssigneeIDs = []string{"ana"}

	events := []Event{updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "done"})}
	if recipients := ResolveRecipients(events, directory); len(recipients) != 0 {
		t.Fatalf("actor's own event must not create a notification: %#v", recipients)
	}
}

// TestResolveRecipientsPersonalBoardOwnerOnly mirrors a personal board
// directory: the owner is the only board member and the only actor. Workspace
// members who are not on the board, including project managers and admins, must
// never receive the batch.
func TestResolveRecipientsPersonalBoardOwnerOnly(t *testing.T) {
	directory := testDirectory(
		testPerson("owner", userRole, true, true),
		testPerson("carol", pmRole, true, false),
		testPerson("dave", adminRole, true, false),
	)
	directory.AssigneeIDs = []string{"owner"}
	directory.WatcherIDs = []string{"owner"}

	events := []Event{
		updateEvent("e1", "owner", Change{Type: "task.status_changed", From: "todo", To: "done"}),
		testEvent("e2", "owner", EventAssigneesChanged, AssigneesPayload([]string{"carol"}, nil)),
		// Comments are rejected by the API on personal boards; this event only
		// proves the resolver would not pull a project manager in through a
		// mention even if a stale event existed.
		testEvent("e3", "owner", EventCommentAdded, CommentPayload("c1", "hello", []string{"carol"}, "")),
	}
	if recipients := ResolveRecipients(events, directory); len(recipients) != 0 {
		t.Fatalf("personal board events must not notify other users: %#v", recipients)
	}
}

func TestResolveRecipientsNewAssigneeFlag(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),
		testPerson("carol", pmRole, true, true),
	)
	directory.AssigneeIDs = []string{"bob"}

	events := []Event{testEvent("e1", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, nil))}
	recipients := recipientsByID(ResolveRecipients(events, directory))

	if !recipients["bob"].NewAssignee {
		t.Fatal("newly assigned user should be flagged")
	}
	if recipients["carol"].NewAssignee {
		t.Fatal("project manager is not newly assigned")
	}
}

// TestResolveRecipientsRemovedThenReaddedLatestWins covers a batch where one
// event removes an assignee and a later event adds them back. The final
// assignment state wins, so the user is still a recipient and is not shown an
// "unassigned" line for the round trip.
func TestResolveRecipientsRemovedThenReaddedLatestWins(t *testing.T) {
	directory := testDirectory(testPerson("bob", userRole, true, true))
	directory.AssigneeIDs = []string{"bob"}

	events := []Event{
		testEvent("e1", "ana", EventAssigneesChanged, AssigneesPayload(nil, []string{"bob"})),
		testEvent("e2", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, nil)),
	}
	recipients := recipientsByID(ResolveRecipients(events, directory))

	bob, ok := recipients["bob"]
	if !ok {
		t.Fatalf("re-added assignee must stay a recipient: %#v", recipients)
	}
	if !bob.NewAssignee {
		t.Fatal("re-added assignee should be flagged as newly assigned")
	}
	copy := composeFor(t, bob, map[string]string{"ana": "Ana"})
	assertLines(t, copy.Lines, "Ana assigned you to this task")
}

// TestResolveRecipientsRemovedLastStaysExcluded is the inverse: if the last
// assignment event removes the user, every event in the batch excludes them.
func TestResolveRecipientsRemovedLastStaysExcluded(t *testing.T) {
	directory := testDirectory(testPerson("bob", userRole, true, true))
	directory.AssigneeIDs = nil

	events := []Event{
		testEvent("e1", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, nil)),
		testEvent("e2", "ana", EventAssigneesChanged, AssigneesPayload(nil, []string{"bob"})),
	}
	if recipients := ResolveRecipients(events, directory); len(recipients) != 0 {
		t.Fatalf("assignee removed by the last assignment event must be excluded: %#v", recipients)
	}
}

func TestResolveRecipientsMentionRequestingBoardMember(t *testing.T) {
	directory := testDirectory(
		testPerson("frank", userRole, true, false),
		testPerson("gina", userRole, false, true),
	)
	event := testEvent("e1", "ana", EventCommentAdded, CommentPayload("c1", "hi", []string{"frank", "gina"}, ""))

	recipients := ResolveRecipients([]Event{event}, directory)
	if len(recipients) != 0 {
		t.Fatalf("non-board and inactive mentioned users must fail closed: %#v", recipients)
	}
}
