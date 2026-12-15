package notification

import (
	"strings"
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

func TestMentionsHandled(t *testing.T) {
	if MentionsHandled(nil) {
		t.Fatal("nil payload cannot be handled")
	}
	if MentionsHandled(map[string]any{}) {
		t.Fatal("missing key is not handled")
	}
	if MentionsHandled(map[string]any{PayloadMentionsHandled: false}) {
		t.Fatal("false is not handled")
	}
	if MentionsHandled(map[string]any{PayloadMentionsHandled: "true"}) {
		t.Fatal("only a real true value is handled")
	}
	if !MentionsHandled(map[string]any{PayloadMentionsHandled: true}) {
		t.Fatal("true must be handled")
	}
}

// TestResolveRecipientsHandledMentionsExcludeEveryBranch proves that a
// directly handled comment event never adds its mentioned users through the
// assignee, watcher, parent-author, or mention branch. Only unmentioned
// watchers and assignees still receive the comment in the batch.
func TestResolveRecipientsHandledMentionsExcludeEveryBranch(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),   // assignee + mentioned
		testPerson("hank", userRole, true, true),  // watcher + mentioned
		testPerson("grace", userRole, true, true), // parent author + mentioned
		testPerson("frank", userRole, true, true), // mentioned only
		testPerson("ivan", userRole, true, true),  // assignee, not mentioned
		testPerson("judy", userRole, true, true),  // watcher, not mentioned
		testPerson("carol", pmRole, true, true),
	)
	directory.AssigneeIDs = []string{"bob", "ivan"}
	directory.WatcherIDs = []string{"hank", "judy"}

	payload := CommentPayload("c1", "hello", []string{"bob", "hank", "grace", "frank"}, "")
	payload[PayloadMentionsHandled] = true
	event := testEvent("e1", "ana", EventCommentAdded, payload)
	event.ParentAuthorID = "grace"

	recipients := recipientsByID(ResolveRecipients([]Event{event}, directory))
	if len(recipients) != 2 {
		t.Fatalf("recipients = %#v, want only unmentioned assignee ivan and watcher judy", recipients)
	}
	for _, userID := range []string{"ivan", "judy"} {
		recipient, ok := recipients[userID]
		if !ok {
			t.Fatalf("%s should still receive the comment event", userID)
		}
		if len(recipient.Events) != 1 || recipient.Events[0].ID != "e1" {
			t.Fatalf("%s events = %#v, want the handled comment event", userID, recipient.Events)
		}
		if recipient.Mentioned || recipient.ParentAuthor || recipient.NewAssignee {
			t.Fatalf("%s flags = %#v, want no direct flags", userID, recipient)
		}
	}
	for _, userID := range []string{"bob", "hank", "grace", "frank"} {
		if _, ok := recipients[userID]; ok {
			t.Fatalf("%s was mentioned and handled directly, must not also receive the batch comment", userID)
		}
	}
	if _, ok := recipients["carol"]; ok {
		t.Fatal("project managers never receive comment batches")
	}
	if _, ok := recipients["ana"]; ok {
		t.Fatal("the actor must be excluded")
	}
}

// TestResolveRecipientsHandledMentionsKeepOtherBatchEvents proves the direct
// exclusion is scoped to the handled comment event: a mentioned assignee still
// receives other events in the same batch.
func TestResolveRecipientsHandledMentionsKeepOtherBatchEvents(t *testing.T) {
	directory := testDirectory(
		testPerson("bob", userRole, true, true),   // assignee + mentioned
		testPerson("hank", userRole, true, true),  // watcher, not mentioned
		testPerson("frank", userRole, true, true), // mentioned only
	)
	directory.AssigneeIDs = []string{"bob"}
	directory.WatcherIDs = []string{"hank"}

	payload := CommentPayload("c1", "hello", []string{"bob", "frank"}, "")
	payload[PayloadMentionsHandled] = true
	comment := testEvent("e1", "ana", EventCommentAdded, payload)
	update := updateEvent("e2", "ana", Change{Type: "task.status_changed", From: "todo", To: "in_progress"})

	recipients := recipientsByID(ResolveRecipients([]Event{comment, update}, directory))
	if len(recipients) != 2 {
		t.Fatalf("recipients = %#v, want bob and hank only", recipients)
	}

	bob := recipients["bob"]
	if len(bob.Events) != 1 || bob.Events[0].ID != "e2" {
		t.Fatalf("bob events = %#v, want only the task update", bob.Events)
	}
	if bob.Mentioned {
		t.Fatal("bob's handled mention must not be reported as a batch mention")
	}
	if got := strings.Join(RecipientKinds(bob), ","); got != KindUpdate {
		t.Fatalf("bob kinds = %q, want %q", got, KindUpdate)
	}

	hank := recipients["hank"]
	if len(hank.Events) != 1 || hank.Events[0].ID != "e1" {
		t.Fatalf("hank events = %#v, want only the comment", hank.Events)
	}
	if got := strings.Join(RecipientKinds(hank), ","); got != KindComment {
		t.Fatalf("hank kinds = %q, want %q", got, KindComment)
	}

	if _, ok := recipients["frank"]; ok {
		t.Fatal("frank was only mentioned on the handled comment and has no other events, so must not receive a batch")
	}
	if _, ok := recipients["ana"]; ok {
		t.Fatal("the actor must be excluded")
	}
}

// TestResolveRecipientsOldMentionEventsKeepBatchBehavior keeps the pre-change
// behavior for events without mentionsHandled (and for an explicit false):
// mentioned watchers, assignees, and parent authors still get the comment in
// the batch.
func TestResolveRecipientsOldMentionEventsKeepBatchBehavior(t *testing.T) {
	for _, tc := range []struct {
		name  string
		value any
		set   bool
	}{
		{name: "legacy event without key"},
		{name: "explicit false", value: false, set: true},
	} {
		t.Run(tc.name, func(t *testing.T) {
			directory := testDirectory(
				testPerson("bob", userRole, true, true),
				testPerson("hank", userRole, true, true),
				testPerson("grace", userRole, true, true),
				testPerson("frank", userRole, true, true),
				testPerson("ivan", userRole, true, true),
				testPerson("judy", userRole, true, true),
			)
			directory.AssigneeIDs = []string{"bob", "ivan"}
			directory.WatcherIDs = []string{"hank", "judy"}

			payload := CommentPayload("c1", "hello", []string{"bob", "hank", "grace", "frank"}, "")
			if tc.set {
				payload[PayloadMentionsHandled] = tc.value
			}
			event := testEvent("e1", "ana", EventCommentAdded, payload)
			event.ParentAuthorID = "grace"

			recipients := recipientsByID(ResolveRecipients([]Event{event}, directory))
			for _, userID := range []string{"bob", "hank", "grace", "frank", "ivan", "judy"} {
				if _, ok := recipients[userID]; !ok {
					t.Fatalf("%s should receive the legacy comment batch", userID)
				}
			}
			if len(recipients) != 6 {
				t.Fatalf("recipients = %#v, want six", recipients)
			}
			if !recipients["bob"].Mentioned || !recipients["hank"].Mentioned || !recipients["frank"].Mentioned {
				t.Fatal("mentioned watcher, assignee, and plain user should keep the mention flag")
			}
			if !recipients["grace"].ParentAuthor || !recipients["grace"].Mentioned {
				t.Fatal("mentioned parent author should keep both flags")
			}
		})
	}
}
