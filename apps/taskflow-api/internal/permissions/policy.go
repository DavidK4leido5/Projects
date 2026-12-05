package permissions

import (
	"fmt"
	"strings"
)

const (
	RoleAdmin          = "ADMIN"
	RoleProjectManager = "PROJECT_MANAGER"
	RoleUser           = "USER"
)

var Roles = []string{RoleAdmin, RoleProjectManager, RoleUser}

// Board kinds. Personal boards are private to their creator; team and project
// boards are collaborative and use membership.
const (
	BoardKindPersonal = "personal"
	BoardKindTeam     = "team"
	BoardKindProject  = "project"
)

// CollaborativeBoard reports whether a board kind is shared between members.
func CollaborativeBoard(kind string) bool {
	return kind == BoardKindTeam || kind == BoardKindProject
}

const (
	ActionBoardCreate        = "board:create"
	ActionBoardView          = "board:view"
	ActionBoardUpdate        = "board:update"
	ActionBoardDelete        = "board:delete"
	ActionBoardMembersManage = "board:members:manage"
	ActionColumnManage       = "column:manage"
	ActionTaskCreate         = "task:create"
	ActionTaskView           = "task:view"
	ActionTaskUpdate         = "task:update"
	ActionTaskDelete         = "task:delete"
	ActionTaskMove           = "task:move"
	ActionTaskAssignSelf     = "task:assign:self"
	ActionTaskAssignOthers   = "task:assign:others"
	ActionCommentCreate      = "comment:create"
	ActionCommentView        = "comment:view"
	ActionCommentUpdateOwn   = "comment:update:own"
	ActionCommentUpdateAny   = "comment:update:any"
	ActionCommentDeleteOwn   = "comment:delete:own"
	ActionCommentDeleteAny   = "comment:delete:any"
	ActionCommentResolveOwn  = "comment:resolve:own"
	ActionCommentResolveAny  = "comment:resolve:any"
	ActionCommentAssign      = "comment:assign"
	ActionCommentPin         = "comment:pin"
	ActionUserManage         = "user:manage"
	ActionAuditView          = "audit:view"
)

var UserEditableTaskFields = []string{
	"title", "subtitle", "status", "description", "priority", "dueAt", "labels", "checklist", "attachments", "pullRequestUrl",
}

var RoleActions = map[string][]string{
	RoleAdmin: {
		ActionBoardCreate, ActionBoardView, ActionBoardUpdate, ActionBoardDelete,
		ActionBoardMembersManage, ActionColumnManage,
		ActionTaskCreate, ActionTaskView, ActionTaskUpdate, ActionTaskDelete,
		ActionTaskMove, ActionTaskAssignSelf, ActionTaskAssignOthers,
		ActionCommentCreate, ActionCommentView, ActionCommentUpdateOwn,
		ActionCommentUpdateAny, ActionCommentDeleteOwn, ActionCommentDeleteAny,
		ActionCommentResolveOwn, ActionCommentResolveAny, ActionCommentAssign,
		ActionCommentPin,
		ActionUserManage, ActionAuditView,
	},
	RoleProjectManager: {
		ActionBoardCreate, ActionBoardView, ActionBoardUpdate, ActionBoardDelete,
		ActionBoardMembersManage, ActionColumnManage,
		ActionTaskCreate, ActionTaskView, ActionTaskUpdate, ActionTaskDelete,
		ActionTaskMove, ActionTaskAssignSelf, ActionTaskAssignOthers,
		ActionCommentCreate, ActionCommentView, ActionCommentUpdateOwn,
		ActionCommentUpdateAny, ActionCommentDeleteOwn, ActionCommentDeleteAny,
		ActionCommentResolveOwn, ActionCommentResolveAny, ActionCommentAssign,
		ActionCommentPin,
	},
	RoleUser: {
		ActionBoardCreate, ActionBoardView, ActionBoardUpdate, ActionBoardDelete,
		ActionTaskCreate, ActionTaskView, ActionTaskUpdate, ActionTaskDelete,
		ActionTaskMove, ActionTaskAssignSelf,
		ActionCommentCreate, ActionCommentView,
		ActionCommentUpdateOwn, ActionCommentDeleteOwn, ActionCommentResolveOwn,
	},
}

var actionSets = func() map[string]map[string]bool {
	out := make(map[string]map[string]bool, len(RoleActions))
	for role, actions := range RoleActions {
		set := make(map[string]bool, len(actions))
		for _, action := range actions {
			set[action] = true
		}
		out[role] = set
	}
	return out
}()

var boardActions = map[string]bool{
	ActionBoardView: true, ActionBoardUpdate: true, ActionBoardDelete: true,
	ActionBoardMembersManage: true, ActionColumnManage: true,
	ActionTaskView: true, ActionTaskUpdate: true, ActionTaskCreate: true,
	ActionTaskDelete: true, ActionTaskMove: true, ActionTaskAssignSelf: true,
	ActionTaskAssignOthers: true,
	ActionCommentCreate:    true, ActionCommentView: true, ActionCommentUpdateOwn: true,
	ActionCommentUpdateAny: true, ActionCommentDeleteOwn: true, ActionCommentDeleteAny: true,
	ActionCommentResolveOwn: true, ActionCommentResolveAny: true,
	ActionCommentAssign: true, ActionCommentPin: true,
}

type User struct {
	ID       string
	Role     string
	IsActive bool
}

type Resource struct {
	BoardID              string
	BoardKind            string
	IsBoardOwner         bool
	IsMember             bool
	IsAssignee           bool
	TaskCreatedBy        string
	BoardChanged         bool
	CommentAuthorID      string
	TargetUserID         string
	TargetRole           string
	ChangedFields        []string
	CurrentAssigneeIDs   []string
	ResultingAssigneeIDs []string
}

type ForbiddenError struct {
	Action string
}

func (e *ForbiddenError) Error() string {
	return fmt.Sprintf("You do not have permission to %s", e.Action)
}

func (e *ForbiddenError) Code() string { return "FORBIDDEN" }

func Can(user User, action string, resource Resource) bool {
	if !user.IsActive {
		return false
	}
	if !actionSets[user.Role][action] {
		return false
	}
	isAdmin := user.Role == RoleAdmin
	isPersonal := resource.BoardKind == BoardKindPersonal
	if action == ActionBoardCreate && user.Role == RoleUser && !isPersonal {
		return false
	}
	if boardActions[action] {
		if isPersonal {
			if !resource.IsBoardOwner {
				return false
			}
		} else if !isAdmin {
			if resource.BoardID == "" || !resource.IsMember {
				return false
			}
		}
	}
	if isPersonal {
		// Personal boards have no members, comments, watchers, or mentions.
		if action == ActionBoardMembersManage || strings.HasPrefix(action, "comment:") {
			return false
		}
	}
	if user.Role == RoleUser {
		switch action {
		case ActionBoardUpdate, ActionBoardDelete:
			if !isPersonal || !resource.IsBoardOwner {
				return false
			}
		case ActionTaskCreate, ActionTaskDelete:
			if !isPersonal || !resource.IsBoardOwner {
				return false
			}
		case ActionTaskUpdate, ActionTaskMove:
			if isPersonal {
				if !resource.IsBoardOwner {
					return false
				}
			} else if !resource.IsAssignee {
				return false
			}
		case ActionTaskAssignSelf:
			// Self-service claim: an unassigned USER may add or remove
			// themselves on a collaborative board. hasOwnership still requires
			// the target to be the actor, and selfOnlyAssigneeChange rejects
			// any change to somebody else's assignment.
			if isPersonal && !resource.IsBoardOwner {
				return false
			}
		}
	}
	if action == ActionTaskMove && user.Role == RoleUser && resource.BoardChanged {
		// Only ADMIN and PROJECT_MANAGER may move a task to another board.
		return false
	}
	if action == ActionBoardMembersManage && !isAdmin && resource.TargetRole == RoleAdmin {
		return false
	}
	if action == ActionTaskUpdate && !passesTaskFieldRules(user, resource) {
		return false
	}
	return hasOwnership(action, user, resource)
}

// CanAccessBoard is the legacy collaborative membership helper. It has no board
// kind input, so it must not be used for personal boards; those are owner-only
// and are checked by Can with Resource.BoardKind and Resource.IsBoardOwner.
func CanAccessBoard(user User, boardID string, memberBoardIDs map[string]bool) bool {
	return user.IsActive && (user.Role == RoleAdmin || memberBoardIDs[boardID])
}

func AssertCan(user User, action string, resource Resource) error {
	if !Can(user, action, resource) {
		return &ForbiddenError{Action: action}
	}
	return nil
}

func hasOwnership(action string, user User, resource Resource) bool {
	switch action {
	case ActionCommentUpdateOwn, ActionCommentDeleteOwn, ActionCommentResolveOwn:
		return resource.CommentAuthorID == user.ID
	case ActionCommentUpdateAny, ActionCommentDeleteAny, ActionCommentResolveAny,
		ActionCommentAssign, ActionCommentPin:
		return user.Role != RoleUser
	case ActionTaskAssignSelf:
		if resource.TargetUserID != user.ID {
			return false
		}
		if resource.BoardKind == BoardKindPersonal {
			return true
		}
		return selfOnlyAssigneeChange(user.ID, resource.CurrentAssigneeIDs, resource.ResultingAssigneeIDs)
	case ActionTaskAssignOthers:
		return user.Role != RoleUser
	default:
		return true
	}
}

// selfOnlyAssigneeChange reports whether current and next assignee lists
// differ only in the actor's own membership. Other assignees must stay exactly
// as they were.
func selfOnlyAssigneeChange(userID string, current, next []string) bool {
	otherCurrent := without(current, userID)
	otherNext := without(next, userID)
	if len(otherCurrent) != len(otherNext) {
		return false
	}
	for _, id := range otherCurrent {
		if !contains(otherNext, id) {
			return false
		}
	}
	return true
}

func passesTaskFieldRules(user User, resource Resource) bool {
	if user.Role != RoleUser {
		return true
	}
	if resource.BoardKind == BoardKindPersonal && resource.IsBoardOwner {
		if len(resource.ChangedFields) == 0 {
			return false
		}
		return true
	}
	fields := resource.ChangedFields
	if len(fields) == 0 {
		return false
	}
	whitelist := make(map[string]bool, len(UserEditableTaskFields))
	for _, field := range UserEditableTaskFields {
		whitelist[field] = true
	}
	for _, field := range fields {
		if !whitelist[field] {
			return false
		}
	}
	if !contains(fields, "assignees") {
		return true
	}
	current := resource.CurrentAssigneeIDs
	next := resource.ResultingAssigneeIDs
	otherCurrent := without(current, user.ID)
	otherNext := without(next, user.ID)
	if len(otherCurrent) != len(otherNext) {
		return false
	}
	for _, id := range otherCurrent {
		if !contains(otherNext, id) {
			return false
		}
	}
	return true
}

func without(values []string, excluded string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value != excluded {
			out = append(out, value)
		}
	}
	return out
}

func contains(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}
