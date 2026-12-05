package permissions

import "fmt"

const (
	RoleAdmin          = "ADMIN"
	RoleProjectManager = "PROJECT_MANAGER"
	RoleUser           = "USER"
)

var Roles = []string{RoleAdmin, RoleProjectManager, RoleUser}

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
	"status", "description", "priority", "dueAt", "labels", "checklist", "attachments", "pullRequestUrl",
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
		ActionBoardView, ActionTaskView, ActionTaskUpdate, ActionTaskMove,
		ActionTaskAssignSelf, ActionCommentCreate, ActionCommentView,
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
	IsMember             bool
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
	if boardActions[action] && !isAdmin {
		if resource.BoardID == "" || !resource.IsMember {
			return false
		}
	}
	if action == ActionBoardMembersManage && !isAdmin && resource.TargetRole == RoleAdmin {
		return false
	}
	if action == ActionTaskUpdate && !passesTaskFieldRules(user, resource) {
		return false
	}
	return hasOwnership(action, user, resource)
}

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
		return resource.TargetUserID == user.ID
	case ActionTaskAssignOthers:
		return user.Role != RoleUser
	default:
		return true
	}
}

func passesTaskFieldRules(user User, resource Resource) bool {
	if user.Role != RoleUser {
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
