package permissions

import "testing"

func TestCanRoleActionMatrix(t *testing.T) {
	admin := User{ID: "admin", Role: RoleAdmin, IsActive: true}
	pm := User{ID: "pm", Role: RoleProjectManager, IsActive: true}
	user := User{ID: "user", Role: RoleUser, IsActive: true}
	member := Resource{BoardID: "board", IsMember: true}

	cases := []struct {
		name     string
		user     User
		action   string
		resource Resource
		want     bool
	}{
		{"admin sees any board", admin, ActionBoardView, Resource{BoardID: "board"}, true},
		{"pm sees member board", pm, ActionBoardView, member, true},
		{"pm cannot see non-member board", pm, ActionBoardView, Resource{BoardID: "board"}, false},
		{"user cannot create board", user, ActionBoardCreate, Resource{}, false},
		{"pm can create board", pm, ActionBoardCreate, Resource{}, true},
		{"user cannot update board", user, ActionBoardUpdate, member, false},
		{"pm can update board", pm, ActionBoardUpdate, member, true},
		{"user cannot manage members", user, ActionBoardMembersManage, member, false},
		{"pm cannot manage admin target", pm, ActionBoardMembersManage, Resource{BoardID: "board", IsMember: true, TargetRole: RoleAdmin}, false},
		{"pm can manage user target", pm, ActionBoardMembersManage, Resource{BoardID: "board", IsMember: true, TargetRole: RoleUser}, true},
		{"user cannot create task", user, ActionTaskCreate, member, false},
		{"pm can create task", pm, ActionTaskCreate, member, true},
		{"user can move task", user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, ChangedFields: []string{"status"}}, true},
		{"user cannot edit title", user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, ChangedFields: []string{"title"}}, false},
		{"user can self assign", user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "user"}, true},
		{"user cannot assign others", user, ActionTaskAssignOthers, Resource{BoardID: "board", IsMember: true, TargetUserID: "other"}, false},
		{"pm can assign others", pm, ActionTaskAssignOthers, member, true},
		{"user cannot comment on non-member board", user, ActionCommentCreate, Resource{BoardID: "board"}, false},
		{"user can comment on member board", user, ActionCommentCreate, member, true},
		{"user edits own comment", user, ActionCommentUpdateOwn, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "user"}, true},
		{"user cannot edit other comment", user, ActionCommentUpdateAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, false},
		{"pm can edit other comment", pm, ActionCommentUpdateAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, true},
		{"user resolves own", user, ActionCommentResolveOwn, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "user"}, true},
		{"user cannot resolve other", user, ActionCommentResolveAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, false},
		{"user cannot pin", user, ActionCommentPin, member, false},
		{"pm can pin", pm, ActionCommentPin, member, true},
		{"only admin manages users", admin, ActionUserManage, Resource{}, true},
		{"pm cannot manage users", pm, ActionUserManage, Resource{}, false},
		{"only admin views audit", admin, ActionAuditView, Resource{}, true},
		{"user cannot view audit", user, ActionAuditView, Resource{}, false},
		{"inactive admin denied", User{ID: "admin", Role: RoleAdmin, IsActive: false}, ActionBoardView, Resource{BoardID: "board"}, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := Can(tc.user, tc.action, tc.resource); got != tc.want {
				t.Fatalf("Can(%s, %s) = %v, want %v", tc.user.Role, tc.action, got, tc.want)
			}
		})
	}
}

func TestUserTaskFieldWhitelist(t *testing.T) {
	user := User{ID: "user", Role: RoleUser, IsActive: true}
	for _, field := range UserEditableTaskFields {
		resource := Resource{BoardID: "board", IsMember: true, ChangedFields: []string{field}}
		if !Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("expected whitelisted field %q to be allowed", field)
		}
	}
	for _, field := range []string{"title", "subtitle", "boardId", "notifyEmail", "assignees", "createdBy", "taskType"} {
		resource := Resource{BoardID: "board", IsMember: true, ChangedFields: []string{field}}
		if Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("expected non-whitelisted field %q to be denied", field)
		}
	}
	if !Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, ChangedFields: []string{"pullRequestUrl"}}) {
		t.Fatal("expected pullRequestUrl to be whitelisted for USER")
	}
	if Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, ChangedFields: []string{"pullRequestUrl", "taskType"}}) {
		t.Fatal("expected a taskType change to be denied for USER")
	}
	if Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true}) {
		t.Fatal("empty changed field set must be denied for USER")
	}
}

func TestTaskAssignSelfOwnership(t *testing.T) {
	user := User{ID: "user-1", Role: RoleUser, IsActive: true}
	if !Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "user-1"}) {
		t.Fatal("expected self assignment to be allowed")
	}
	if Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "other"}) {
		t.Fatal("expected assigning self action to another user to be denied")
	}
}

func TestCanAccessBoard(t *testing.T) {
	memberBoards := map[string]bool{"board-1": true}
	if !CanAccessBoard(User{ID: "u", Role: RoleUser, IsActive: true}, "board-1", memberBoards) {
		t.Fatal("member should access board")
	}
	if CanAccessBoard(User{ID: "u", Role: RoleUser, IsActive: true}, "board-2", memberBoards) {
		t.Fatal("non-member should not access board")
	}
	if !CanAccessBoard(User{ID: "a", Role: RoleAdmin, IsActive: true}, "board-2", memberBoards) {
		t.Fatal("admin should access any board")
	}
}

func TestAssertCan(t *testing.T) {
	err := AssertCan(User{ID: "u", Role: RoleUser, IsActive: true}, ActionUserManage, Resource{})
	if err == nil {
		t.Fatal("expected forbidden error")
	}
	forbidden, ok := err.(*ForbiddenError)
	if !ok || forbidden.Code() != "FORBIDDEN" {
		t.Fatalf("unexpected error: %#v", err)
	}
}

func TestRoleActionSetsMatchContract(t *testing.T) {
	expected := map[string][]string{
		ActionBoardCreate:        {RoleAdmin, RoleProjectManager},
		ActionBoardView:          {RoleAdmin, RoleProjectManager, RoleUser},
		ActionBoardUpdate:        {RoleAdmin, RoleProjectManager},
		ActionBoardDelete:        {RoleAdmin, RoleProjectManager},
		ActionBoardMembersManage: {RoleAdmin, RoleProjectManager},
		ActionColumnManage:       {RoleAdmin, RoleProjectManager},
		ActionTaskCreate:         {RoleAdmin, RoleProjectManager},
		ActionTaskView:           {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskUpdate:         {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskDelete:         {RoleAdmin, RoleProjectManager},
		ActionTaskMove:           {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskAssignSelf:     {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskAssignOthers:   {RoleAdmin, RoleProjectManager},
		ActionCommentCreate:      {RoleAdmin, RoleProjectManager, RoleUser},
		ActionCommentView:        {RoleAdmin, RoleProjectManager, RoleUser},
		ActionCommentUpdateOwn:   {RoleAdmin, RoleProjectManager, RoleUser},
		ActionCommentUpdateAny:   {RoleAdmin, RoleProjectManager},
		ActionCommentDeleteOwn:   {RoleAdmin, RoleProjectManager, RoleUser},
		ActionCommentDeleteAny:   {RoleAdmin, RoleProjectManager},
		ActionCommentResolveOwn:  {RoleAdmin, RoleProjectManager, RoleUser},
		ActionCommentResolveAny:  {RoleAdmin, RoleProjectManager},
		ActionCommentAssign:      {RoleAdmin, RoleProjectManager},
		ActionCommentPin:         {RoleAdmin, RoleProjectManager},
		ActionUserManage:         {RoleAdmin},
		ActionAuditView:          {RoleAdmin},
	}
	for action, roles := range expected {
		for _, role := range Roles {
			allowed := false
			for _, candidate := range roles {
				if candidate == role {
					allowed = true
					break
				}
			}
			if got := actionSets[role][action]; got != allowed {
				t.Fatalf("role %s action %s = %v, want %v", role, action, got, allowed)
			}
		}
	}
}
