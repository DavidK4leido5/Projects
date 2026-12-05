package notification

import (
	"strings"
	"testing"
)

func TestComposeBoardInvite(t *testing.T) {
	invite := ComposeBoardInvite("Website Refresh", "Morgan Lee")
	if invite.Subject != "You were added to Website Refresh" {
		t.Fatalf("subject = %q", invite.Subject)
	}
	if invite.Body != "Morgan Lee added you to Website Refresh" {
		t.Fatalf("body = %q", invite.Body)
	}
	assertLines(t, invite.Lines, "Morgan Lee added you to Website Refresh")

	fallback := ComposeBoardInvite("Operations", "  ")
	if fallback.ActorName != "A teammate" {
		t.Fatalf("fallback actor = %q", fallback.ActorName)
	}
	if fallback.Body != "A teammate added you to Operations" {
		t.Fatalf("fallback body = %q", fallback.Body)
	}
}

func TestBoardInvitePayload(t *testing.T) {
	invite := ComposeBoardInvite("Website Refresh", "Morgan Lee")
	payload := invite.Payload("board-1", "")

	if payload["boardName"] != "Website Refresh" {
		t.Fatalf("boardName = %#v", payload["boardName"])
	}
	if payload["boardId"] != "board-1" {
		t.Fatalf("boardId = %#v", payload["boardId"])
	}
	if payload["actorName"] != "Morgan Lee" {
		t.Fatalf("actorName = %#v", payload["actorName"])
	}
	if payload["href"] != "/boards/board-1" {
		t.Fatalf("href = %#v", payload["href"])
	}
	if payload["eventCount"] != 1 {
		t.Fatalf("eventCount = %#v", payload["eventCount"])
	}
	if payload["actorAvatarUrl"] != nil {
		t.Fatalf("empty avatar should be null, got %#v", payload["actorAvatarUrl"])
	}
	lines, ok := payload["lines"].([]string)
	if !ok || len(lines) != 1 || lines[0] != invite.Body {
		t.Fatalf("lines = %#v", payload["lines"])
	}

	withAvatar := invite.Payload("board-2", " https://example.com/a.png ")
	if withAvatar["actorAvatarUrl"] != "https://example.com/a.png" {
		t.Fatalf("avatar = %#v", withAvatar["actorAvatarUrl"])
	}
}

func TestBoardInviteKinds(t *testing.T) {
	if got := strings.Join(BoardInviteKinds(), ","); got != "board,assigned" {
		t.Fatalf("kinds = %q", got)
	}
	kinds := BoardInviteKinds()
	kinds[0] = "mutated"
	if BoardInviteKinds()[0] != "board" {
		t.Fatal("BoardInviteKinds must return a fresh slice")
	}
}

func TestEmailBodyBoardInvitationHasNoTaskLink(t *testing.T) {
	job := EmailJob{
		Kind:       KindNotificationBatch,
		BatchID:    "batch-1",
		Subject:    "You were added to Website Refresh",
		BoardID:    "board-1",
		Lines:      []string{"Morgan Lee added you to Website Refresh"},
		EventCount: 1,
	}
	body := EmailBody(job, "http://localhost:5173/")
	for _, want := range []string{
		"You were added to Website Refresh:",
		"- Morgan Lee added you to Website Refresh",
		"View board: http://localhost:5173/boards/board-1",
	} {
		if !strings.Contains(body, want) {
			t.Fatalf("body missing %q:\n%s", want, body)
		}
	}
	if strings.Contains(body, "tasks/") || strings.Contains(body, "View task") {
		t.Fatalf("board invitation must not link a task:\n%s", body)
	}
}
