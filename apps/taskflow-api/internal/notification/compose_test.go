package notification

import (
	"strings"
	"testing"
)

func TestStatusCollapseNetMove(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "in_progress"}),
		updateEvent("e2", "ana", Change{Type: "task.status_changed", From: "in_progress", To: "done"}),
	}}
	copy := composeFor(t, recipient, nil)
	assertLines(t, copy.Lines, "moved this task from To Do to Done")
	if copy.EventCount != 2 {
		t.Fatalf("event count = %d, want 2", copy.EventCount)
	}
}

func TestStatusCollapseOmitsNoOp(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "done"}),
		updateEvent("e2", "ana", Change{Type: "task.status_changed", From: "done", To: "todo"}),
	}}
	if _, ok := Compose(recipient, RenderContext{TaskTitle: "Ship it"}); ok {
		t.Fatal("a status round-trip with no remaining changes should produce no copy")
	}
}

func TestFinalPriorityAndDueAndOnceFields(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		updateEvent("e1", "ana",
			Change{Type: "task.priority_changed", From: "low", To: "high"},
			Change{Type: "task.due_changed", From: "", To: "Jan 2, 2026"},
			Change{Type: "task.title_changed", From: "Old", To: "New"},
			Change{Type: "task.description_changed"},
		),
		updateEvent("e2", "ana",
			Change{Type: "task.priority_changed", From: "high", To: "urgent"},
			Change{Type: "task.title_changed", From: "New", To: "Newer"},
		),
	}}
	copy := composeFor(t, recipient, nil)
	assertLines(t, copy.Lines,
		"set priority to Urgent",
		"set the due date to Jan 2, 2026",
		"changed the title",
		"updated the description",
	)
}

func TestChecklistAggregation(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		testEvent("e1", "ana", EventChecklistAdded, ChecklistPayload("Design")),
		testEvent("e2", "ana", EventChecklistAdded, ChecklistPayload("Build")),
		testEvent("e3", "ana", EventChecklistCompleted, ChecklistPayload("Design")),
		testEvent("e4", "ana", EventChecklistRenamed, ChecklistRenamePayload("Build", "Ship")),
		testEvent("e5", "ana", EventChecklistDeleted, ChecklistPayload("Old")),
	}}
	copy := composeFor(t, recipient, nil)
	assertLines(t, copy.Lines,
		"added 2 checklist items (Design, Build)",
		"completed checklist item \"Design\"",
		"renamed checklist item \"Build\" to \"Ship\"",
		"deleted checklist item \"Old\"",
	)
}

func TestAssignmentCopy(t *testing.T) {
	names := map[string]string{"ana": "Ana", "bob": "Bob"}
	events := []Event{testEvent("e1", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, nil))}

	assignedCopy, assignedOK := Compose(Recipient{UserID: "bob", NewAssignee: true, Events: events}, RenderContext{TaskTitle: "Ship it", Names: names})
	if !assignedOK {
		t.Fatal("new assignee should get copy")
	}
	if assignedCopy.Subject != "Ana assigned you to Ship it" {
		t.Fatalf("subject = %q", assignedCopy.Subject)
	}
	assertLines(t, assignedCopy.Lines, "Ana assigned you to this task")

	manager := composeFor(t, Recipient{UserID: "carol", Events: events}, names)
	if manager.Subject != "1 update on Ship it" {
		t.Fatalf("subject = %q", manager.Subject)
	}
	assertLines(t, manager.Lines, "assigned Bob")
}

func TestMentionAndReplyLinesComeFirstAndSurviveCap(t *testing.T) {
	events := []Event{
		updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "done"}),
		updateEvent("e2", "ana", Change{Type: "task.priority_changed", From: "low", To: "high"}),
		updateEvent("e3", "ana", Change{Type: "task.due_changed", From: "", To: "Jan 2, 2026"}),
		updateEvent("e4", "ana", Change{Type: "task.title_changed"}),
		updateEvent("e5", "ana", Change{Type: "task.description_changed"}),
		updateEvent("e6", "ana", Change{Type: "task.board_changed"}),
		testEvent("e7", "ana", EventLabelsChanged, LabelsPayload([]string{"X"}, nil)),
		testEvent("e8", "ana", EventChecklistAdded, ChecklistPayload("Item")),
		testEvent("e9", "ana", EventCommentAdded, CommentPayload("c1", "hi there", []string{"bob"}, "")),
		testEvent("e10", "ana", EventAttachmentAdded, AttachmentPayload("a1", "a.png")),
	}
	recipient := Recipient{UserID: "bob", Mentioned: true, ParentAuthor: true, Events: events}
	copy := composeFor(t, recipient, map[string]string{"ana": "Ana"})

	if copy.Lines[0] != "mentioned you in a comment" {
		t.Fatalf("direct mention line must be first: %#v", copy.Lines)
	}
	if copy.Lines[1] != "replied to your comment" {
		t.Fatalf("direct reply line must be second: %#v", copy.Lines)
	}
	if len(copy.Lines) != 7 {
		t.Fatalf("capped lines = %#v, want 6 content lines plus the remainder line", copy.Lines)
	}
	if copy.Lines[len(copy.Lines)-1] != "and 6 more changes" {
		t.Fatalf("remainder line = %q", copy.Lines[len(copy.Lines)-1])
	}
	if copy.Subject != "Ana mentioned you on Ship it" {
		t.Fatalf("subject = %q", copy.Subject)
	}
}

func TestLabelNetNamesCapped(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		testEvent("e1", "ana", EventLabelsChanged, LabelsPayload(
			[]string{"A", "B", "C", "D", "E"},
			[]string{"B"},
		)),
	}}
	copy := composeFor(t, recipient, nil)
	assertLines(t, copy.Lines, "added labels A, C, D and 1 more")
}

func TestCommentSummaryAndSubject(t *testing.T) {
	events := []Event{
		testEvent("e1", "ana", EventCommentAdded, CommentPayload("c1", "first", nil, "")),
		testEvent("e2", "ana", EventCommentAdded, CommentPayload("c2", "second", nil, "")),
	}
	copy := composeFor(t, Recipient{UserID: "hank", Events: events}, nil)
	assertLines(t, copy.Lines, "left 2 comments; latest: second")
	if copy.Subject != "2 new comments on Ship it" {
		t.Fatalf("subject = %q", copy.Subject)
	}

	single, ok := Compose(Recipient{UserID: "hank", Events: events[:1]}, RenderContext{TaskTitle: "Ship it"})
	if !ok {
		t.Fatal("single comment should compose")
	}
	if single.Subject != "New comment on Ship it" {
		t.Fatalf("subject = %q", single.Subject)
	}
	assertLines(t, single.Lines, "commented: first")
}

func TestAttachmentsCapped(t *testing.T) {
	recipient := Recipient{UserID: "bob", Events: []Event{
		testEvent("e1", "ana", EventAttachmentAdded, AttachmentPayload("a1", "a.png")),
		testEvent("e2", "ana", EventAttachmentAdded, AttachmentPayload("a2", "b.png")),
		testEvent("e3", "ana", EventAttachmentAdded, AttachmentPayload("a3", "c.png")),
		testEvent("e4", "ana", EventAttachmentDeleted, AttachmentPayload("a1", "a.png")),
	}}
	copy := composeFor(t, recipient, nil)
	assertContainsLine(t, copy.Lines, `attached 3 files ("a.png", "b.png" and 1 more)`)
	assertContainsLine(t, copy.Lines, `deleted attachment "a.png"`)
}

func TestBatchKindsAreSemantic(t *testing.T) {
	events := []Event{
		updateEvent("e1", "ana", Change{Type: "task.status_changed", From: "todo", To: "done"}),
		testEvent("e2", "ana", EventCommentAdded, CommentPayload("c1", "hi", []string{"frank"}, "")),
	}
	kinds := Kinds(events)
	if strings.Join(kinds, ",") != "update,comment,mention" {
		t.Fatalf("kinds = %#v", kinds)
	}
	if BatchKind(events) != KindUpdate {
		t.Fatalf("batch kind = %q", BatchKind(events))
	}

	assigned := []Event{testEvent("e3", "ana", EventAssigneesChanged, AssigneesPayload([]string{"bob"}, nil))}
	if BatchKind(assigned) != KindAssigned {
		t.Fatalf("batch kind = %q", BatchKind(assigned))
	}
	checklist := []Event{
		testEvent("e4", "ana", EventChecklistAdded, ChecklistPayload("Item")),
		testEvent("e5", "ana", EventAttachmentAdded, AttachmentPayload("a1", "a.png")),
	}
	if strings.Join(Kinds(checklist), ",") != "checklist,attachment" {
		t.Fatalf("kinds = %#v", Kinds(checklist))
	}
}
