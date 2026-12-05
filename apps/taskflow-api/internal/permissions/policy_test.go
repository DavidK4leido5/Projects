package permissions

import "testing"

func activeUser(id, role string) User {
	return User{ID: id, Role: role, IsActive: true}
}

func TestCanRoleActionMatrix(t *testing.T) {
	admin := activeUser("admin", RoleAdmin)
	pm := activeUser("pm", RoleProjectManager)
	user := activeUser("user", RoleUser)
	member := Resource{BoardID: "board", IsMember: true}

	cases := []struct {
		name     string
		user     User
		action   string
		resource Resource
		want     bool
	}{
		{"admin sees any collaborative board", admin, ActionBoardView, Resource{BoardID: "board"}, true},
		{"pm sees member board", pm, ActionBoardView, member, true},
		{"pm cannot see non-member board", pm, ActionBoardView, Resource{BoardID: "board"}, false},
		{"user cannot create a collaborative board", user, ActionBoardCreate, Resource{BoardKind: BoardKindTeam}, false},
		{"user can create a personal board", user, ActionBoardCreate, Resource{BoardKind: BoardKindPersonal}, true},
		{"pm can create a team board", pm, ActionBoardCreate, Resource{BoardKind: BoardKindTeam}, true},
		{"user cannot update a collaborative board", user, ActionBoardUpdate, member, false},
		{"pm can update a collaborative board", pm, ActionBoardUpdate, member, true},
		{"user cannot manage members", user, ActionBoardMembersManage, member, false},
		{"pm cannot manage admin target", pm, ActionBoardMembersManage, Resource{BoardID: "board", IsMember: true, TargetRole: RoleAdmin}, false},
		{"pm can manage user target", pm, ActionBoardMembersManage, Resource{BoardID: "board", IsMember: true, TargetRole: RoleUser}, true},
		{"user cannot create a task on a collaborative board", user, ActionTaskCreate, member, false},
		{"pm can create task", pm, ActionTaskCreate, member, true},
		{"user assigned can update task", user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{"status"}}, true},
		{"user unassigned cannot update task", user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, ChangedFields: []string{"status"}}, false},
		{"user assigned can edit title", user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{"title"}}, true},
		{"user assigned cannot delete task", user, ActionTaskDelete, Resource{BoardID: "board", IsMember: true, IsAssignee: true}, false},
		{"user assigned can self assign", user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, IsAssignee: true, TargetUserID: "user"}, true},
		{"user unassigned can self claim", user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "user"}, true},
		{"user unassigned cannot self assign another user", user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "other"}, false},
		{"user assigned cannot assign others", user, ActionTaskAssignOthers, Resource{BoardID: "board", IsMember: true, IsAssignee: true, TargetUserID: "other"}, false},
		{"pm can assign others", pm, ActionTaskAssignOthers, member, true},
		{"user cannot comment on non-member board", user, ActionCommentCreate, Resource{BoardID: "board"}, false},
		{"user can comment on member board without being assigned", user, ActionCommentCreate, member, true},
		{"user edits own comment", user, ActionCommentUpdateOwn, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "user"}, true},
		{"user cannot edit other comment", user, ActionCommentUpdateAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, false},
		{"pm can edit other comment", pm, ActionCommentUpdateAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, true},
		{"user resolves own", user, ActionCommentResolveOwn, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "user"}, true},
		{"user cannot resolve other", user, ActionCommentResolveAny, Resource{BoardID: "board", IsMember: true, CommentAuthorID: "other"}, false},
		{"user cannot pin", user, ActionCommentPin, member, false},
		{"pm can pin", pm, ActionCommentPin, member, true},
		{"admin updates tasks on a non-member collaborative board", admin, ActionTaskUpdate, Resource{BoardID: "board", ChangedFields: []string{"title"}}, true},
		{"admin deletes tasks on a non-member collaborative board", admin, ActionTaskDelete, Resource{BoardID: "board"}, true},
		{"admin manages members of a collaborative board", admin, ActionBoardMembersManage, Resource{BoardID: "board"}, true},
		{"pm deletes tasks on a member board", pm, ActionTaskDelete, member, true},
		{"pm manages members of a member board", pm, ActionBoardMembersManage, member, true},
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

func TestBoardKindHelpers(t *testing.T) {
	if !CollaborativeBoard(BoardKindTeam) || !CollaborativeBoard(BoardKindProject) {
		t.Fatal("team and project boards must be collaborative")
	}
	if CollaborativeBoard(BoardKindPersonal) {
		t.Fatal("personal boards must not be collaborative")
	}
	if CollaborativeBoard("") {
		t.Fatal("an unknown board kind must not be treated as collaborative")
	}
}

func TestUserPersonalBoardRules(t *testing.T) {
	owner := activeUser("owner", RoleUser)
	otherUser := activeUser("other", RoleUser)
	pm := activeUser("pm", RoleProjectManager)
	admin := activeUser("admin", RoleAdmin)
	ownedPersonal := Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true, IsMember: true}
	foreignPersonal := Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsMember: true}

	cases := []struct {
		name     string
		user     User
		action   string
		resource Resource
		want     bool
	}{
		{"owner views personal board", owner, ActionBoardView, ownedPersonal, true},
		{"owner updates personal board", owner, ActionBoardUpdate, ownedPersonal, true},
		{"owner deletes personal board", owner, ActionBoardDelete, ownedPersonal, true},
		{"owner creates task", owner, ActionTaskCreate, ownedPersonal, true},
		{"owner views task", owner, ActionTaskView, ownedPersonal, true},
		{"owner updates task", owner, ActionTaskUpdate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true, ChangedFields: []string{"title"}}, true},
		{"owner moves task", owner, ActionTaskMove, ownedPersonal, true},
		{"owner deletes task", owner, ActionTaskDelete, ownedPersonal, true},
		{"owner assigns self", owner, ActionTaskAssignSelf, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true, TargetUserID: "owner"}, true},
		{"owner cannot comment", owner, ActionCommentCreate, ownedPersonal, false},
		{"owner cannot view comments", owner, ActionCommentView, ownedPersonal, false},
		{"owner cannot manage members", owner, ActionBoardMembersManage, ownedPersonal, false},
		{"pm owner can update personal board", pm, ActionBoardUpdate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}, true},
		{"pm owner cannot manage personal members", pm, ActionBoardMembersManage, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}, false},
		{"pm owner cannot comment", pm, ActionCommentCreate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}, false},
		{"admin owner can update personal board", admin, ActionBoardUpdate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}, true},
		{"admin owner cannot comment", admin, ActionCommentCreate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}, false},
		{"other user cannot view personal board", otherUser, ActionBoardView, foreignPersonal, false},
		{"other user cannot update personal board", otherUser, ActionBoardUpdate, foreignPersonal, false},
		{"other user cannot update personal task", otherUser, ActionTaskUpdate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsAssignee: true, ChangedFields: []string{"status"}}, false},
		{"pm cannot view foreign personal board", pm, ActionBoardView, foreignPersonal, false},
		{"pm cannot update foreign personal board", pm, ActionBoardUpdate, foreignPersonal, false},
		{"pm cannot create task on foreign personal board", pm, ActionTaskCreate, foreignPersonal, false},
		{"pm cannot move task on foreign personal board", pm, ActionTaskMove, foreignPersonal, false},
		{"admin cannot view foreign personal board", admin, ActionBoardView, foreignPersonal, false},
		{"admin cannot update foreign personal board", admin, ActionBoardUpdate, foreignPersonal, false},
		{"admin cannot delete foreign personal board", admin, ActionBoardDelete, foreignPersonal, false},
		{"admin cannot update foreign personal task", admin, ActionTaskUpdate, Resource{BoardID: "personal", BoardKind: BoardKindPersonal, ChangedFields: []string{"status"}}, false},
		{"admin cannot create task on foreign personal board", admin, ActionTaskCreate, foreignPersonal, false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			if got := Can(tc.user, tc.action, tc.resource); got != tc.want {
				t.Fatalf("Can(%s, %s) = %v, want %v", tc.user.Role, tc.action, got, tc.want)
			}
		})
	}
}

func TestUserCollaborativeTaskRules(t *testing.T) {
	user := activeUser("user", RoleUser)
	assigned := Resource{BoardID: "board", IsMember: true, IsAssignee: true}
	unassigned := Resource{BoardID: "board", IsMember: true}

	for _, field := range UserEditableTaskFields {
		resource := assigned
		resource.ChangedFields = []string{field}
		if !Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("assigned user should be allowed to change %q", field)
		}
	}
	for _, field := range []string{"boardId", "notifyEmail", "taskType"} {
		resource := assigned
		resource.ChangedFields = []string{field}
		if Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("assigned user must not change %q", field)
		}
	}
	if Can(user, ActionTaskUpdate, unassigned) {
		t.Fatal("unassigned user must not update a collaborative task")
	}
	if !Can(user, ActionTaskView, unassigned) {
		t.Fatal("board members may view collaborative tasks without being assigned")
	}
	if !Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{"status"}}) {
		t.Fatal("assigned user may move a task on the same board")
	}
	if Can(user, ActionTaskMove, Resource{BoardID: "board", IsMember: true, IsAssignee: true, BoardChanged: true}) {
		t.Fatal("user must not move a task to another board")
	}
	if !Can(activeUser("pm", RoleProjectManager), ActionTaskMove, Resource{BoardID: "board", IsMember: true, BoardChanged: true}) {
		t.Fatal("pm may move tasks between boards")
	}
	if !Can(activeUser("admin", RoleAdmin), ActionTaskMove, Resource{BoardID: "board", BoardChanged: true}) {
		t.Fatal("admin may move tasks between boards")
	}
	if Can(user, ActionTaskCreate, Resource{BoardID: "board", IsMember: true, IsAssignee: true}) {
		t.Fatal("user must not create tasks on collaborative boards")
	}
	if Can(user, ActionTaskDelete, Resource{BoardID: "board", IsMember: true, IsAssignee: true}) {
		t.Fatal("user must not delete tasks on collaborative boards")
	}
	if Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, TaskCreatedBy: "user", ChangedFields: []string{"status"}}) {
		t.Fatal("being the task creator must not grant update rights to an unassigned user")
	}
	if Can(user, ActionBoardUpdate, Resource{BoardID: "board", IsMember: true}) {
		t.Fatal("user must not update collaborative boards")
	}
	if !Can(user, ActionCommentCreate, Resource{BoardID: "board", IsMember: true}) {
		t.Fatal("comments keep the existing collaborator rule")
	}
}

func TestUserTaskFieldWhitelist(t *testing.T) {
	user := activeUser("user", RoleUser)
	for _, field := range UserEditableTaskFields {
		resource := Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{field}}
		if !Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("expected whitelisted field %q to be allowed", field)
		}
	}
	for _, field := range []string{"boardId", "notifyEmail", "assignees", "createdBy", "taskType"} {
		resource := Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{field}}
		if Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("expected non-whitelisted field %q to be denied", field)
		}
	}
	if !Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{"pullRequestUrl"}}) {
		t.Fatal("expected pullRequestUrl to be whitelisted for USER")
	}
	if Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true, ChangedFields: []string{"pullRequestUrl", "taskType"}}) {
		t.Fatal("expected a taskType change to be denied for USER")
	}
	if Can(user, ActionTaskUpdate, Resource{BoardID: "board", IsMember: true, IsAssignee: true}) {
		t.Fatal("empty changed field set must be denied for USER")
	}
}

func TestPersonalOwnerCanEditAllTaskFields(t *testing.T) {
	user := activeUser("owner", RoleUser)
	resource := Resource{BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true}
	for _, field := range []string{"title", "subtitle", "description", "priority", "taskType", "notifyEmail", "pullRequestUrl"} {
		resource.ChangedFields = []string{field}
		if !Can(user, ActionTaskUpdate, resource) {
			t.Fatalf("personal owner should be allowed to change %q", field)
		}
	}
	resource.ChangedFields = nil
	if Can(user, ActionTaskUpdate, resource) {
		t.Fatal("empty changed field set must be denied")
	}
}

func TestTaskAssignSelfOwnership(t *testing.T) {
	user := activeUser("user-1", RoleUser)
	if !Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, IsAssignee: true, TargetUserID: "user-1"}) {
		t.Fatal("expected an assigned user's self assignment to be allowed")
	}
	if !Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "user-1"}) {
		t.Fatal("expected an unassigned user to be able to claim a collaborative task themselves")
	}
	if Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, IsAssignee: true, TargetUserID: "other"}) {
		t.Fatal("expected assigning self action to another user to be denied")
	}
	if Can(user, ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "other"}) {
		t.Fatal("expected an unassigned user's self assignment action to deny another target")
	}
}

func TestUserSelfAssignOnlyChangesSelf(t *testing.T) {
	user := activeUser("user", RoleUser)
	cases := []struct {
		name    string
		current []string
		next    []string
		target  string
		want    bool
	}{
		{"claim unassigned task", nil, []string{"user"}, "user", true},
		{"add self beside another assignee", []string{"other"}, []string{"other", "user"}, "user", true},
		{"remove self and keep another assignee", []string{"other", "user"}, []string{"other"}, "user", true},
		{"unassign self", []string{"user"}, nil, "user", true},
		{"cannot remove another assignee", []string{"other"}, []string{"user"}, "user", false},
		{"cannot add another assignee", nil, []string{"user", "other"}, "user", false},
		{"cannot replace another assignee", []string{"other"}, []string{"other", "third"}, "user", false},
		{"target must be the actor", []string{"user"}, []string{"other"}, "other", false},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			resource := Resource{
				BoardID:              "board",
				IsMember:             true,
				CurrentAssigneeIDs:   tc.current,
				ResultingAssigneeIDs: tc.next,
				TargetUserID:         tc.target,
			}
			if got := Can(user, ActionTaskAssignSelf, resource); got != tc.want {
				t.Fatalf("Can(USER, %s) = %v, want %v", ActionTaskAssignSelf, got, tc.want)
			}
		})
	}
	// A personal board owner still manages their own board's task normally.
	if !Can(user, ActionTaskAssignSelf, Resource{
		BoardID: "personal", BoardKind: BoardKindPersonal, IsBoardOwner: true,
		ResultingAssigneeIDs: []string{"user"}, TargetUserID: "user",
	}) {
		t.Fatal("expected a personal board owner to be able to assign themselves")
	}
	// ADMIN and PROJECT_MANAGER self-assign behavior is unchanged.
	if !Can(activeUser("pm", RoleProjectManager), ActionTaskAssignSelf, Resource{BoardID: "board", IsMember: true, TargetUserID: "pm"}) {
		t.Fatal("expected a project manager to keep self assignment")
	}
	if !Can(activeUser("admin", RoleAdmin), ActionTaskAssignSelf, Resource{BoardID: "board", TargetUserID: "admin"}) {
		t.Fatal("expected an admin to keep self assignment on any collaborative board")
	}
}

func TestCanAccessBoard(t *testing.T) {
	memberBoards := map[string]bool{"board-1": true}
	if !CanAccessBoard(activeUser("u", RoleUser), "board-1", memberBoards) {
		t.Fatal("member should access board")
	}
	if CanAccessBoard(activeUser("u", RoleUser), "board-2", memberBoards) {
		t.Fatal("non-member should not access board")
	}
	if !CanAccessBoard(activeUser("a", RoleAdmin), "board-2", memberBoards) {
		t.Fatal("admin should access any collaborative board")
	}
}

func TestAssertCan(t *testing.T) {
	err := AssertCan(activeUser("u", RoleUser), ActionUserManage, Resource{})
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
		ActionBoardCreate:        {RoleAdmin, RoleProjectManager, RoleUser},
		ActionBoardView:          {RoleAdmin, RoleProjectManager, RoleUser},
		ActionBoardUpdate:        {RoleAdmin, RoleProjectManager, RoleUser},
		ActionBoardDelete:        {RoleAdmin, RoleProjectManager, RoleUser},
		ActionBoardMembersManage: {RoleAdmin, RoleProjectManager},
		ActionColumnManage:       {RoleAdmin, RoleProjectManager},
		ActionTaskCreate:         {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskView:           {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskUpdate:         {RoleAdmin, RoleProjectManager, RoleUser},
		ActionTaskDelete:         {RoleAdmin, RoleProjectManager, RoleUser},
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
