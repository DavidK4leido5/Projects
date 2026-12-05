package notification

import (
	"strings"
	"testing"
)

func TestRecipientKindsOnlyMarkActualNewAssigneeAsAssigned(t *testing.T) {
	event := testEvent("event-1", "actor", EventAssigneesChanged, AssigneesPayload([]string{"new"}, nil))
	events := []Event{event}

	newAssignee := Recipient{UserID: "new", NewAssignee: true, Events: events}
	if got := strings.Join(RecipientKinds(newAssignee), ","); got != KindAssigned+","+KindUpdate {
		t.Fatalf("new assignee kinds = %q, want assigned,update", got)
	}
	if got := RecipientKind(newAssignee); got != KindAssigned {
		t.Fatalf("new assignee primary kind = %q", got)
	}

	existingAssignee := Recipient{UserID: "existing", Events: events}
	if got := strings.Join(RecipientKinds(existingAssignee), ","); got != KindUpdate {
		t.Fatalf("existing assignee kinds = %q, want %q", got, KindUpdate)
	}

	projectManager := Recipient{UserID: "pm", Events: events}
	if got := strings.Join(RecipientKinds(projectManager), ","); got != KindUpdate {
		t.Fatalf("project manager kinds = %q, want %q", got, KindUpdate)
	}
}

func TestRecipientKindsOnlyMarkActuallyMentionedUser(t *testing.T) {
	event := testEvent("event-2", "actor", EventCommentAdded,
		CommentPayload("comment-1", "hello", []string{"mentioned"}, ""))
	events := []Event{event}

	mentioned := Recipient{UserID: "mentioned", Mentioned: true, Events: events}
	if got := strings.Join(RecipientKinds(mentioned), ","); got != KindMention+","+KindComment {
		t.Fatalf("mentioned kinds = %q, want mention,comment", got)
	}
	if got := RecipientKind(mentioned); got != KindMention {
		t.Fatalf("mentioned primary kind = %q", got)
	}

	notMentioned := Recipient{UserID: "assignee", Events: events}
	if got := strings.Join(RecipientKinds(notMentioned), ","); got != KindComment {
		t.Fatalf("assignee kinds = %q, want comment only", got)
	}
	if got := RecipientKind(notMentioned); got != KindComment {
		t.Fatalf("assignee primary kind = %q", got)
	}
}

func TestRecipientKindsIncludeChecklistAndAttachment(t *testing.T) {
	events := []Event{
		testEvent("event-3", "actor", EventChecklistCompleted, ChecklistPayload("Review copy")),
		testEvent("event-4", "actor", EventAttachmentAdded, AttachmentPayload("attachment-1", "spec.pdf")),
	}
	recipient := Recipient{UserID: "assignee", Events: events}
	if got := strings.Join(RecipientKinds(recipient), ","); got != KindChecklist+","+KindAttachment {
		t.Fatalf("mixed kinds = %q, want checklist,attachment", got)
	}
	if got := RecipientKind(recipient); got != KindChecklist {
		t.Fatalf("mixed primary kind = %q", got)
	}
}
