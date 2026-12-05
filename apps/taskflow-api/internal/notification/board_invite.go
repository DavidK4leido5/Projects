package notification

import "strings"

// KindBoardMemberAdded is the direct board-invitation notification kind. A
// board invitation is written immediately by the API transaction instead of
// flowing through notification_events, so it has no task id.
const KindBoardMemberAdded = "board.member_added"

// BoardInvite is the rendered copy for one direct board invitation.
type BoardInvite struct {
	BoardName string
	Subject   string
	Body      string
	ActorName string
	Lines     []string
}

// ComposeBoardInvite renders the notification and email copy for a board
// invitation. The actor falls back to "A teammate" when the profile has no
// name, matching the batched notification copy.
func ComposeBoardInvite(boardName, actorName string) BoardInvite {
	actor := strings.TrimSpace(actorName)
	if actor == "" {
		actor = "A teammate"
	}
	board := strings.TrimSpace(boardName)
	body := actor + " added you to " + board
	return BoardInvite{
		BoardName: board,
		Subject:   "You were added to " + board,
		Body:      body,
		ActorName: actor,
		Lines:     []string{body},
	}
}

// Payload builds the browser notification payload for a board invitation. The
// href is board-only because the notification has no task id.
func (invite BoardInvite) Payload(boardID, actorAvatarURL string) map[string]any {
	payload := map[string]any{
		"boardName":      invite.BoardName,
		"boardId":        boardID,
		"actorName":      invite.ActorName,
		"actorAvatarUrl": nil,
		"lines":          invite.Lines,
		"eventCount":     1,
		"href":           "/boards/" + boardID,
	}
	if avatar := strings.TrimSpace(actorAvatarURL); avatar != "" {
		payload["actorAvatarUrl"] = avatar
	}
	return payload
}

// BoardInviteKinds returns the browser filter kinds for a board invitation.
// assigned is included because the invite assigns the user to the board.
func BoardInviteKinds() []string {
	return []string{"board", KindAssigned}
}
