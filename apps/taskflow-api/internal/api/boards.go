package api

import (
	"errors"
	"html"
	"net/http"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func (a *API) bootstrap(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	profile, err := a.store.ProfileForUser(r.Context(), user.ID, user.Email)
	if err != nil {
		a.logger.Error("load profile", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load profile")
		return
	}
	boards, err := a.store.ListBoardsForUser(r.Context(), user.ID)
	if err != nil {
		a.logger.Error("list boards", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load boards")
		return
	}
	tasks, err := a.store.ListTasksForUser(r.Context(), user.ID)
	if err != nil {
		a.logger.Error("list tasks", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load tasks")
		return
	}
	if err := a.decorateTaskUnread(r.Context(), user.ID, tasks); err != nil {
		a.logger.Error("decorate task unread", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load tasks")
		return
	}
	labels, err := a.store.ListLabels(r.Context())
	if err != nil {
		a.logger.Error("list labels", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load labels")
		return
	}
	var members []model.Profile
	if user.Role == permissions.RoleAdmin {
		members, err = a.store.ActiveWorkspaceMembers(r.Context())
	} else {
		members, err = a.store.ActiveWorkspaceMembersForUser(r.Context(), user.ID)
	}
	if err != nil {
		a.logger.Error("list workspace members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"boards": boards, "tasks": tasks, "labels": labels,
		"members": members, "user": profile,
	})
}

func (a *API) listWorkspaceMembers(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	if !a.authorizeGlobal(w, user, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	adminCount, err := a.store.ActiveAdminCount(r.Context())
	if err != nil {
		a.logger.Error("count workspace admins", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	if r.URL.Query().Get("page") == "" {
		members, err := a.store.ActiveWorkspaceMembers(r.Context())
		if err != nil {
			a.logger.Error("list workspace members", "error", err)
			writeError(w, http.StatusInternalServerError, "could not load members")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{
			"members": members, "total": len(members), "activeAdminCount": adminCount,
		})
		return
	}
	page, pageSize := pageParams(r, 12)
	members, total, err := a.store.ListWorkspaceMembersPage(
		r.Context(), r.URL.Query().Get("search"), page, pageSize,
	)
	if err != nil {
		a.logger.Error("list workspace members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"members": members, "total": total, "page": page, "pageSize": pageSize,
		"hasMore": page*pageSize < total, "activeAdminCount": adminCount,
	})
}

func (a *API) patchWorkspaceMemberRole(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	if !a.authorizeGlobal(w, user, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	var request struct {
		Role string `json:"role"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	role := strings.ToUpper(strings.TrimSpace(request.Role))
	targetID := r.PathValue("userId")
	if targetID == user.ID {
		writeError(w, http.StatusForbidden, "you cannot change your own role")
		return
	}
	profile, err := a.store.UpdateUser(r.Context(), user.ID, targetID, store.UserPatch{Role: &role})
	if errors.Is(err, store.ErrInvalidRole) {
		writeError(w, http.StatusBadRequest, "role must be ADMIN, PROJECT_MANAGER, or USER")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one active admin is required")
		return
	}
	if err != nil {
		a.logger.Error("update workspace member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update member")
		return
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "user.role_changed", "user", profile.ID, nil, map[string]any{"role": profile.Role})
	writeJSON(w, http.StatusOK, map[string]any{"member": profile})
}

func (a *API) listBoards(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	boards, err := a.store.ListBoardsForUser(r.Context(), user.ID)
	if err != nil {
		a.logger.Error("list boards", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load boards")
		return
	}
	members, err := a.store.ActiveWorkspaceMembers(r.Context())
	if err != nil {
		a.logger.Error("list members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	profile, err := a.store.ProfileForUser(r.Context(), user.ID, user.Email)
	if err != nil {
		a.logger.Error("load profile", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load profile")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"boards": boards, "members": members, "user": profile})
}

type boardRequest struct {
	Name        string `json:"name"`
	Description string `json:"description"`
	Kind        string `json:"kind"`
	Tint        string `json:"tint"`
	Icon        string `json:"icon"`
	Pinned      bool   `json:"pinned"`
	Archived    bool   `json:"archived"`
}

func validBoardKind(kind string) bool {
	return kind == permissions.BoardKindPersonal ||
		kind == permissions.BoardKindTeam ||
		kind == permissions.BoardKindProject
}

// personalAssigneeIDsValid reports whether every requested assignee is the
// personal board owner. Personal boards have no other members.
func personalAssigneeIDsValid(ownerID string, userIDs []string) bool {
	for _, userID := range userIDs {
		if userID != ownerID {
			return false
		}
	}
	return true
}

func (a *API) createBoard(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	var request boardRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	request.Name = strings.TrimSpace(request.Name)
	if request.Name == "" || len(request.Name) > 80 {
		writeError(w, http.StatusBadRequest, "name is required and must be 80 characters or fewer")
		return
	}
	kind := strings.TrimSpace(strings.ToLower(request.Kind))
	if kind == "" && user.Role == permissions.RoleUser {
		kind = permissions.BoardKindPersonal
	}
	if !validBoardKind(kind) {
		writeError(w, http.StatusBadRequest, "invalid board kind")
		return
	}
	// USER accounts may only create personal boards. The policy also enforces
	// this; rejecting here keeps the error explicit.
	if !a.authorizeGlobal(w, user, permissions.ActionBoardCreate, permissions.Resource{BoardKind: kind}) {
		return
	}
	board, err := a.store.CreateBoard(r.Context(), model.Board{
		Name: request.Name, Description: strings.TrimSpace(request.Description), Kind: kind,
		Tint: request.Tint, Icon: request.Icon, Pinned: request.Pinned, Archived: request.Archived, CreatedBy: user.ID,
	})
	if err != nil {
		a.logger.Error("create board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not create board")
		return
	}
	board.Role = user.Role
	board.MemberCount = 1
	_ = a.store.AddAudit(r.Context(), user.ID, "board.create", "board", board.ID, nil, map[string]any{"name": board.Name})
	writeJSON(w, http.StatusCreated, map[string]any{"board": board})
}

type boardPatchRequest struct {
	Name        *string `json:"name"`
	Description *string `json:"description"`
	Kind        *string `json:"kind"`
	Tint        *string `json:"tint"`
	Icon        *string `json:"icon"`
	Pinned      *bool   `json:"pinned"`
	Archived    *bool   `json:"archived"`
}

func (a *API) getBoard(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	id := r.PathValue("id")
	if !a.authorizeBoardAction(r.Context(), w, user, id, permissions.ActionBoardView, permissions.Resource{}) {
		return
	}
	boards, err := a.store.ListBoardsForUser(r.Context(), user.ID)
	if err != nil {
		a.logger.Error("load board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board")
		return
	}
	for _, board := range boards {
		if board.ID == id {
			writeJSON(w, http.StatusOK, map[string]any{"board": board})
			return
		}
	}
	writeError(w, http.StatusNotFound, "board not found")
}

func (a *API) patchBoard(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
		return
	}
	if !a.authorizeBoardAction(r.Context(), w, user, id, permissions.ActionBoardUpdate, permissions.Resource{}) {
		return
	}
	var request boardPatchRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if request.Name != nil {
		name := strings.TrimSpace(*request.Name)
		if name == "" || len(name) > 80 {
			writeError(w, http.StatusBadRequest, "name is required and must be 80 characters or fewer")
			return
		}
		request.Name = &name
	}
	if request.Kind != nil {
		kind := strings.TrimSpace(strings.ToLower(*request.Kind))
		if !validBoardKind(kind) {
			writeError(w, http.StatusBadRequest, "invalid board kind")
			return
		}
		request.Kind = &kind
	}
	if user.Role == permissions.RoleUser && request.Kind != nil && *request.Kind != permissions.BoardKindPersonal {
		writeError(w, http.StatusForbidden, "users cannot convert a personal board into a collaborative board")
		return
	}
	if request.Kind != nil && *request.Kind == permissions.BoardKindPersonal {
		// A collaborative board can have several members, which is exactly the
		// state a personal board must never have. Only a board that is already
		// personal can keep that kind.
		access, err := a.store.BoardAccessContext(r.Context(), user.ID, id)
		if err != nil {
			a.logger.Error("load board access", "error", err)
			writeError(w, http.StatusInternalServerError, "could not check board")
			return
		}
		if access.Kind != permissions.BoardKindPersonal {
			writeError(w, http.StatusConflict, "collaborative boards cannot be converted to personal")
			return
		}
	}
	board, err := a.store.UpdateBoard(r.Context(), id, store.BoardPatch{
		Name: request.Name, Description: request.Description, Kind: request.Kind,
		Tint: request.Tint, Icon: request.Icon, Pinned: request.Pinned, Archived: request.Archived,
	})
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board not found")
		return
	}
	if err != nil {
		a.logger.Error("update board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update board")
		return
	}
	board.Role = user.Role
	if count, countErr := a.store.BoardMemberCount(r.Context(), id); countErr == nil {
		board.MemberCount = count
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "board.update", "board", id, nil, map[string]any{"board": board})
	writeJSON(w, http.StatusOK, map[string]any{"board": board})
}

func (a *API) deleteBoard(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
		return
	}
	if !a.authorizeBoardAction(r.Context(), w, user, id, permissions.ActionBoardDelete, permissions.Resource{}) {
		return
	}
	err := a.store.DeleteBoard(r.Context(), id)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board not found")
		return
	}
	if err != nil {
		a.logger.Error("delete board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not delete board")
		return
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "board.delete", "board", id, nil, nil)
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) listBoardMembers(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if !a.authorizeBoardAction(r.Context(), w, user, id, permissions.ActionBoardView, permissions.Resource{}) {
		return
	}
	access, err := a.store.BoardAccessContext(r.Context(), user.ID, id)
	if err != nil {
		a.logger.Error("load board access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board")
		return
	}
	if access.Kind == permissions.BoardKindPersonal {
		writeError(w, http.StatusForbidden, "member management is not available on personal boards")
		return
	}
	if r.URL.Query().Get("page") == "" {
		members, err := a.store.BoardMembers(r.Context(), id)
		if err != nil {
			a.logger.Error("list board members", "error", err)
			writeError(w, http.StatusInternalServerError, "could not load board members")
			return
		}
		writeJSON(w, http.StatusOK, map[string]any{"members": members})
		return
	}
	page, pageSize := pageParams(r, 12)
	members, total, err := a.store.ListBoardMembersPage(
		r.Context(), id, r.URL.Query().Get("search"), page, pageSize,
	)
	if err != nil {
		a.logger.Error("list board members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"members": members, "total": total, "page": page, "pageSize": pageSize,
		"hasMore": page*pageSize < total,
	})
}

func (a *API) listBoardMemberCandidates(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	id := r.PathValue("id")
	if !a.authorizeBoardAction(r.Context(), w, user, id, permissions.ActionBoardMembersManage, permissions.Resource{}) {
		return
	}
	page, pageSize := pageParams(r, 12)
	includeAdmins := user.Role == permissions.RoleAdmin
	members, total, err := a.store.ListBoardMemberCandidates(
		r.Context(), id, r.URL.Query().Get("search"), includeAdmins, page, pageSize,
	)
	if err != nil {
		a.logger.Error("list board member candidates", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"members": members, "total": total, "page": page, "pageSize": pageSize,
		"hasMore": page*pageSize < total,
	})
}

func (a *API) addBoardMember(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	boardID := r.PathValue("id")
	var request struct {
		UserID string `json:"userId"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	request.UserID = strings.TrimSpace(request.UserID)
	if request.UserID == "" {
		writeError(w, http.StatusBadRequest, "userId is required")
		return
	}
	target, err := a.store.ProfileForUser(r.Context(), request.UserID, "")
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}
	if err != nil {
		a.logger.Error("load target user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load user")
		return
	}
	if !target.IsActive {
		writeError(w, http.StatusBadRequest, "user is deactivated")
		return
	}
	resource := permissions.Resource{TargetUserID: target.ID, TargetRole: target.Role}
	if !a.authorizeBoardAction(r.Context(), w, user, boardID, permissions.ActionBoardMembersManage, resource) {
		return
	}
	exists, err := a.store.WorkspaceUserExists(r.Context(), request.UserID)
	if err != nil {
		a.logger.Error("check workspace user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check user")
		return
	}
	if !exists {
		writeError(w, http.StatusBadRequest, "user is not an active workspace member")
		return
	}
	member, err := a.store.UpsertBoardMember(r.Context(), boardID, request.UserID, user.ID)
	if err != nil {
		a.logger.Error("add board member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add board member")
		return
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "board.member_added", "board", boardID, nil, map[string]any{"userId": member.UserID})
	writeJSON(w, http.StatusCreated, map[string]any{"member": member})
}

func (a *API) removeBoardMember(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	boardID := r.PathValue("id")
	targetID := r.PathValue("userId")
	target, err := a.store.ProfileForUser(r.Context(), targetID, "")
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board member not found")
		return
	}
	if err != nil {
		a.logger.Error("load target user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load user")
		return
	}
	resource := permissions.Resource{TargetUserID: targetID, TargetRole: target.Role}
	if !a.authorizeBoardAction(r.Context(), w, user, boardID, permissions.ActionBoardMembersManage, resource) {
		return
	}
	if err := a.store.RemoveBoardMember(r.Context(), boardID, targetID); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "board member not found")
			return
		}
		a.logger.Error("remove board member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not remove board member")
		return
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "board.member_removed", "board", boardID, map[string]any{"userId": targetID}, nil)
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) listLabels(w http.ResponseWriter, r *http.Request) {
	labels, err := a.store.ListLabels(r.Context())
	if err != nil {
		a.logger.Error("list labels", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load labels")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"labels": labels})
}

func (a *API) getTask(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{}); !ok {
		return
	}
	task, err := a.store.TaskByID(r.Context(), taskID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}
	if err != nil {
		a.logger.Error("get task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load task")
		return
	}
	tasks := []model.Task{task}
	if err := a.decorateTaskUnread(r.Context(), user.ID, tasks); err != nil {
		a.logger.Error("decorate task unread", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load task")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"task": tasks[0]})
}

func (a *API) setTaskLabels(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"labels"}}); !ok {
		return
	}
	var request struct {
		LabelIDs []string `json:"labelIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := a.store.SetTaskLabels(r.Context(), taskID, user.ID, user.Email, request.LabelIDs); err != nil {
		a.logger.Error("set task labels", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update labels")
		return
	}
	a.getTask(w, r)
}

func (a *API) setTaskAssignees(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	var request struct {
		UserIDs []string `json:"userIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	for i, id := range request.UserIDs {
		request.UserIDs[i] = strings.TrimSpace(id)
	}
	action := permissions.ActionTaskAssignOthers
	if user.Role == permissions.RoleUser {
		action = permissions.ActionTaskAssignSelf
	}
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, action, permissions.Resource{
		TargetUserID:         user.ID,
		ResultingAssigneeIDs: request.UserIDs,
	})
	if !ok {
		return
	}
	if taskContext.BoardKind == permissions.BoardKindPersonal {
		// A personal board has one member, its owner. Arbitrary assignees are
		// not workspace-visible through it.
		if !personalAssigneeIDsValid(taskContext.BoardCreatedBy, request.UserIDs) {
			writeError(w, http.StatusForbidden, "only the board owner can be assigned on a personal board")
			return
		}
	} else if user.Role == permissions.RoleUser {
		otherCurrent := difference(taskContext.AssigneeIDs, user.ID)
		otherResulting := difference(request.UserIDs, user.ID)
		if len(otherCurrent) != len(otherResulting) {
			writeError(w, http.StatusForbidden, "you may only assign or unassign yourself")
			return
		}
		for _, id := range otherCurrent {
			if !containsString(otherResulting, id) {
				writeError(w, http.StatusForbidden, "you may only assign or unassign yourself")
				return
			}
		}
	}
	members, err := a.store.BoardMembers(r.Context(), taskContext.BoardID)
	if err != nil {
		a.logger.Error("load board members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board members")
		return
	}
	byID := make(map[string]model.BoardMember, len(members))
	for _, member := range members {
		if member.IsActive {
			byID[member.UserID] = member
		}
	}
	assignees := make([]model.Assignee, 0, len(request.UserIDs))
	for _, userID := range request.UserIDs {
		member, exists := byID[userID]
		if !exists {
			writeError(w, http.StatusBadRequest, "assignee must be an active board member")
			return
		}
		assignees = append(assignees, model.Assignee{UserID: member.UserID, Email: member.Email})
	}
	if err := a.store.SetTaskAssignees(r.Context(), taskID, user.ID, user.Email, assignees); err != nil {
		a.logger.Error("set task assignees", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update assignees")
		return
	}
	a.getTask(w, r)
}

func (a *API) addChecklistItem(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"checklist"}}); !ok {
		return
	}
	var request struct {
		Label string `json:"label"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	label := strings.TrimSpace(request.Label)
	if label == "" || len(label) > 240 {
		writeError(w, http.StatusBadRequest, "label is required and must be 240 characters or fewer")
		return
	}
	item, err := a.store.AddChecklistItem(r.Context(), taskID, label, user.ID, user.Email)
	if err != nil {
		a.logger.Error("add checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add checklist item")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"item": item})
}

type checklistPatchRequest struct {
	Label     *string        `json:"label"`
	Completed *bool          `json:"completed"`
	CommitSHA nullableString `json:"commitSha"`
}

func (a *API) patchChecklistItem(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	itemID := r.PathValue("id")
	taskID, err := a.store.ChecklistTaskID(r.Context(), itemID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "checklist item not found")
		return
	}
	if err != nil {
		a.logger.Error("find checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not find checklist item")
		return
	}
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"checklist"}})
	if !ok {
		return
	}
	var request checklistPatchRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if request.Label != nil {
		label := strings.TrimSpace(*request.Label)
		if label == "" || len(label) > 240 {
			writeError(w, http.StatusBadRequest, "invalid label")
			return
		}
		request.Label = &label
	}
	patch := store.ChecklistItemPatch{Label: request.Label, Completed: request.Completed}
	if request.CommitSHA.Set {
		if taskContext.TaskType != model.TaskTypeDeveloper {
			writeError(w, http.StatusBadRequest, "commitSha is only available for developer tasks")
			return
		}
		value := ""
		if request.CommitSHA.Value != nil {
			value = strings.TrimSpace(*request.CommitSHA.Value)
		}
		if value == "" {
			patch.ClearCommitSHA = true
		} else {
			sha, err := normalizeCommitSHA(value)
			if err != nil {
				writeError(w, http.StatusBadRequest, err.Error())
				return
			}
			patch.CommitSHA = &sha
		}
	}
	update, err := a.store.UpdateChecklistItem(r.Context(), itemID, patch, user.ID, user.Email)
	if errors.Is(err, store.ErrCommitSHARequired) || errors.Is(err, store.ErrNotDeveloperTask) {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "checklist item not found")
		return
	}
	if err != nil {
		a.logger.Error("update checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update checklist item")
		return
	}
	if !sameOptionalString(update.BeforeCommitSHA, update.Item.CommitSHA) {
		_ = a.store.AddAudit(r.Context(), user.ID, "checklist.commit_sha_changed", "checklist_item", update.Item.ID,
			map[string]any{"taskId": update.Item.TaskID, "commitSha": optionalStringValue(update.BeforeCommitSHA)},
			map[string]any{"taskId": update.Item.TaskID, "commitSha": optionalStringValue(update.Item.CommitSHA)})
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": update.Item})
}

func (a *API) deleteChecklistItem(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	itemID := r.PathValue("id")
	taskID, err := a.store.ChecklistTaskID(r.Context(), itemID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "checklist item not found")
		return
	}
	if err != nil {
		a.logger.Error("find checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not find checklist item")
		return
	}
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"checklist"}}); !ok {
		return
	}
	err = a.store.DeleteChecklistItem(r.Context(), itemID, user.ID, user.Email)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "checklist item not found")
		return
	}
	if err != nil {
		a.logger.Error("delete checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not delete checklist item")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) reorderChecklist(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"checklist"}}); !ok {
		return
	}
	var request struct {
		IDs []string `json:"ids"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := a.store.ReorderChecklist(r.Context(), taskID, request.IDs); err != nil {
		a.logger.Error("reorder checklist", "error", err)
		writeError(w, http.StatusInternalServerError, "could not reorder checklist")
		return
	}
	a.getTask(w, r)
}

func (a *API) listComments(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionCommentView, permissions.Resource{}); !ok {
		return
	}
	comments, err := a.store.ListComments(r.Context(), taskID)
	if err != nil {
		a.logger.Error("list comments", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load comments")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"comments": comments})
}

type commentAttachmentRequest struct {
	StoragePath string   `json:"storagePath"`
	FileName    string   `json:"fileName"`
	MimeType    string   `json:"mimeType"`
	SizeBytes   int64    `json:"sizeBytes"`
	Width       *int     `json:"width"`
	Height      *int     `json:"height"`
	DurationSec *float64 `json:"durationSec"`
}

type createCommentRequest struct {
	Body        string                     `json:"body"`
	BodyHTML    string                     `json:"bodyHtml"`
	PlainText   string                     `json:"plainText"`
	ParentID    *string                    `json:"parentId"`
	AssigneeID  *string                    `json:"assigneeId"`
	Attachments []commentAttachmentRequest `json:"attachments"`
	Kind        string                     `json:"kind"`
	Title       string                     `json:"title"`
}

func (a *API) createComment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionCommentCreate, permissions.Resource{}); !ok {
		return
	}
	var request createCommentRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}

	plainText := strings.TrimSpace(request.PlainText)
	if plainText == "" {
		plainText = strings.TrimSpace(request.Body)
	}
	if plainText == "" || len(plainText) > 20000 {
		writeError(w, http.StatusBadRequest, "comment text is required and must be 20000 characters or fewer")
		return
	}
	title := strings.TrimSpace(request.Title)
	if len(title) > 200 {
		writeError(w, http.StatusBadRequest, "title is too long")
		return
	}
	kind := request.Kind
	if kind == "" {
		kind = "comment"
	}
	if kind != "comment" && kind != "post" {
		writeError(w, http.StatusBadRequest, "invalid comment kind")
		return
	}

	bodyHTML := request.BodyHTML
	if strings.TrimSpace(bodyHTML) == "" {
		bodyHTML = "<p>" + html.EscapeString(plainText) + "</p>"
	}
	bodyHTML = sanitizeHTML(bodyHTML)
	if len(bodyHTML) > 100000 {
		writeError(w, http.StatusBadRequest, "comment HTML is too long")
		return
	}
	// Mentions are derived from the sanitized HTML, never from the request's
	// mentionIds list.
	mentionIDs, mentionEveryone := mentionIDsFromCommentHTML(bodyHTML)

	attachments := make([]store.CommentAttachmentInput, 0, len(request.Attachments))
	for _, item := range request.Attachments {
		attachments = append(attachments, store.CommentAttachmentInput{
			StoragePath: strings.TrimSpace(item.StoragePath),
			FileName:    strings.TrimSpace(item.FileName),
			MimeType:    strings.ToLower(strings.TrimSpace(item.MimeType)),
			SizeBytes:   item.SizeBytes,
			Width:       item.Width,
			Height:      item.Height,
			DurationSec: item.DurationSec,
		})
	}

	commentID, err := a.store.CreateThreadComment(r.Context(), store.CreateCommentInput{
		TaskID: taskID, AuthorID: user.ID, AuthorEmail: user.Email,
		Kind: kind, Title: title, BodyHTML: bodyHTML, PlainText: plainText,
		ParentID: request.ParentID, AssigneeID: request.AssigneeID,
		MentionIDs: mentionIDs, MentionEveryone: mentionEveryone, NotificationEmailEnabled: a.config.NotificationEmailEnabled,
		Attachments: attachments,
	})
	if errors.Is(err, store.ErrInvalidParent) {
		writeError(w, http.StatusBadRequest, "replies must be one level deep")
		return
	}
	if errors.Is(err, store.ErrInvalidAttachment) {
		writeError(w, http.StatusBadRequest, "one or more attachments are invalid")
		return
	}
	if errors.Is(err, store.ErrInvalidComment) {
		writeError(w, http.StatusBadRequest, "invalid comment")
		return
	}
	if err != nil {
		a.logger.Error("create comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add comment")
		return
	}
	comment, err := a.store.CommentByID(r.Context(), taskID, commentID, user.ID)
	if err != nil {
		a.logger.Error("load created comment", "error", err)
		writeError(w, http.StatusInternalServerError, "comment was saved but could not be loaded")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"comment": comment})
}
