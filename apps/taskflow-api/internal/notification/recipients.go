package notification

import (
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/permissions"
)

// Person is one workspace member as seen by the flush.
type Person struct {
	UserID      string
	Email       string
	Name        string
	AvatarURL   string
	Role        string
	IsActive    bool
	BoardMember bool
}

// Directory is the recipient lookup data loaded for one task batch.
type Directory struct {
	People      []Person
	AssigneeIDs []string
	WatcherIDs  []string
}

// PayloadMentionsHandled marks a comment event whose mentioned users already
// received a direct in-app notification (and direct email when enabled) at
// write time. The batch must leave those users out of that event. Events
// written before direct mention delivery do not carry this key and keep the
// old batched mention behavior.
const PayloadMentionsHandled = "mentionsHandled"

// MentionsHandled reports whether a comment event's mentions were already
// delivered directly by the writer.
func MentionsHandled(payload map[string]any) bool {
	handled, _ := payload[PayloadMentionsHandled].(bool)
	return handled
}

// Recipient is one resolved notification recipient plus the events that are
// relevant to them. The actor's own events are already excluded.
type Recipient struct {
	UserID       string
	Email        string
	Name         string
	AvatarURL    string
	NewAssignee  bool
	Mentioned    bool
	ParentAuthor bool
	Events       []Event
}

type recipientState struct {
	person       Person
	events       []Event
	newAssignee  bool
	mentioned    bool
	parentAuthor bool
}

type candidate struct {
	userID       string
	requireBoard bool
	newAssignee  bool
	mentioned    bool
	parentAuthor bool
}

// ResolveRecipients applies the locked phase 1 recipient rules:
//
//   - assignees get updates, assignments, labels, checklist, attachments, and comments
//   - watchers get new comments only
//   - mentioned users get comment mentions, except when the comment event already
//     delivered those mentions directly (payload mentionsHandled); those users are
//     left out of that event for every branch, while other batch events still apply
//   - the parent comment author gets replies
//   - board PROJECT_MANAGER members get updates, assignments, labels, checklist,
//     and attachments, never comments
//   - admins are only recipients when one of the rules above already picks them
//   - the actor, inactive users, non-board users, and removed assignees are excluded
func ResolveRecipients(events []Event, directory Directory) []Recipient {
	people := make(map[string]Person, len(directory.People))
	for _, person := range directory.People {
		people[person.UserID] = person
	}

	// The latest assignment event wins. A user removed and then re-added
	// within the same batch is still a current assignee and must receive the
	// batch; only a user whose final assignment state is removed is excluded.
	assignments := finalAssignmentState(events)

	states := make(map[string]*recipientState)
	order := make([]string, 0)

	for _, event := range events {
		candidates := make([]candidate, 0, 8)
		index := make(map[string]int, 8)
		// Mentioned users on a directly handled comment already have their
		// notification. They must not enter the batch through the assignee,
		// watcher, mention, or parent-author branches for that event. Other
		// events in the batch still reach them normally.
		handledMentions := event.Type == EventCommentAdded && MentionsHandled(event.Payload)
		directMentionIDs := make(map[string]bool, 4)
		if handledMentions {
			for _, userID := range MentionIDs(event.Payload) {
				directMentionIDs[userID] = true
			}
		}
		add := func(userID string, requireBoard, newAssignee, mentioned, parentAuthor bool) {
			if userID == "" || userID == event.ActorID {
				return
			}
			if directMentionIDs[userID] {
				return
			}
			if assigned, ok := assignments[userID]; ok && !assigned {
				return
			}
			person, ok := people[userID]
			if !ok || !person.IsActive {
				return
			}
			if requireBoard && !person.BoardMember {
				return
			}
			if position, ok := index[userID]; ok {
				candidates[position].newAssignee = candidates[position].newAssignee || newAssignee
				candidates[position].mentioned = candidates[position].mentioned || mentioned
				candidates[position].parentAuthor = candidates[position].parentAuthor || parentAuthor
				return
			}
			index[userID] = len(candidates)
			candidates = append(candidates, candidate{
				userID: userID, requireBoard: requireBoard, newAssignee: newAssignee,
				mentioned: mentioned, parentAuthor: parentAuthor,
			})
		}

		switch event.Type {
		case EventTaskUpdated, EventAssigneesChanged, EventLabelsChanged,
			EventChecklistAdded, EventChecklistCompleted, EventChecklistReopened,
			EventChecklistRenamed, EventChecklistDeleted,
			EventAttachmentAdded, EventAttachmentDeleted:
			for _, userID := range directory.AssigneeIDs {
				add(userID, true, false, false, false)
			}
			for _, person := range directory.People {
				if person.IsActive && person.BoardMember && person.Role == permissions.RoleProjectManager {
					add(person.UserID, true, false, false, false)
				}
			}
			if event.Type == EventAssigneesChanged {
				for _, userID := range stringSlice(event.Payload, payloadAdded) {
					add(userID, true, true, false, false)
				}
			}
		case EventCommentAdded:
			for _, userID := range directory.AssigneeIDs {
				add(userID, true, false, false, false)
			}
			for _, userID := range directory.WatcherIDs {
				add(userID, true, false, false, false)
			}
			if !handledMentions {
				for _, userID := range MentionIDs(event.Payload) {
					// A mention is written only for a board member or an active
					// workspace admin. Revalidate that same rule at flush time so a
					// removed member who was mentioned earlier fails closed.
					person, ok := people[userID]
					if !ok || (!person.BoardMember && person.Role != permissions.RoleAdmin) {
						continue
					}
					add(userID, false, false, true, false)
				}
			}
			if event.ParentAuthorID != "" {
				if person, ok := people[event.ParentAuthorID]; ok && person.BoardMember {
					add(event.ParentAuthorID, true, false, false, true)
				}
			}
		}

		for _, item := range candidates {
			state, ok := states[item.userID]
			if !ok {
				state = &recipientState{person: people[item.userID]}
				states[item.userID] = state
				order = append(order, item.userID)
			}
			state.events = append(state.events, event)
			state.newAssignee = state.newAssignee || item.newAssignee
			state.mentioned = state.mentioned || item.mentioned
			state.parentAuthor = state.parentAuthor || item.parentAuthor
		}
	}

	recipients := make([]Recipient, 0, len(order))
	for _, userID := range order {
		state := states[userID]
		recipients = append(recipients, Recipient{
			UserID:       state.person.UserID,
			Email:        state.person.Email,
			Name:         personName(state.person),
			AvatarURL:    state.person.AvatarURL,
			NewAssignee:  state.newAssignee,
			Mentioned:    state.mentioned,
			ParentAuthor: state.parentAuthor,
			Events:       state.events,
		})
	}
	return recipients
}

// finalAssignmentState folds assignment events in order so the latest state
// for each user wins. Users absent from the map were never assigned or
// unassigned in this batch and keep the existing recipient rules.
func finalAssignmentState(events []Event) map[string]bool {
	state := make(map[string]bool)
	for _, event := range events {
		if event.Type != EventAssigneesChanged {
			continue
		}
		for _, userID := range stringSlice(event.Payload, payloadRemoved) {
			state[userID] = false
		}
		for _, userID := range stringSlice(event.Payload, payloadAdded) {
			state[userID] = true
		}
	}
	return state
}

func personName(person Person) string {
	name := strings.TrimSpace(person.Name)
	if name != "" {
		return name
	}
	local := strings.SplitN(strings.TrimSpace(person.Email), "@", 2)[0]
	if local == "" {
		return "A teammate"
	}
	return local
}
