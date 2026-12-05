package api

import (
	"errors"
	"net/http"
	"strconv"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func pageParams(r *http.Request, defaultSize int) (int, int) {
	page, err := strconv.Atoi(r.URL.Query().Get("page"))
	if err != nil || page < 1 {
		page = 1
	}
	pageSize, err := strconv.Atoi(r.URL.Query().Get("pageSize"))
	if err != nil || pageSize < 1 {
		pageSize = defaultSize
	}
	if pageSize > 100 {
		pageSize = 100
	}
	return page, pageSize
}

func (a *API) listUsers(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	if !a.authorizeGlobal(w, user, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	page, pageSize := pageParams(r, 10)
	users, total, err := a.store.ListUsersPage(
		r.Context(),
		r.URL.Query().Get("search"),
		r.URL.Query().Get("role"),
		r.URL.Query().Get("status"),
		page,
		pageSize,
	)
	if err != nil {
		a.logger.Error("list users", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load users")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"users": users, "total": total, "page": page, "pageSize": pageSize,
	})
}

func (a *API) createUser(w http.ResponseWriter, r *http.Request) {
	actor := currentUser(r)
	if !a.authorizeGlobal(w, actor, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	var request struct {
		Email    string `json:"email"`
		Name     string `json:"name"`
		Password string `json:"password"`
		Role     string `json:"role"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	request.Email = strings.ToLower(strings.TrimSpace(request.Email))
	request.Name = strings.TrimSpace(request.Name)
	request.Role = strings.ToUpper(strings.TrimSpace(request.Role))
	if request.Role == "" {
		request.Role = permissions.RoleUser
	}
	if request.Email == "" || request.Name == "" || len(request.Password) < 8 {
		writeError(w, http.StatusBadRequest, "email, name, and a password of at least 8 characters are required")
		return
	}
	profile, err := a.store.CreateUser(r.Context(), request.Email, request.Name, request.Password, request.Role)
	if errors.Is(err, store.ErrDuplicateEmail) {
		writeError(w, http.StatusConflict, "email already exists")
		return
	}
	if errors.Is(err, store.ErrInvalidRole) {
		writeError(w, http.StatusBadRequest, "role must be ADMIN, PROJECT_MANAGER, or USER")
		return
	}
	if errors.Is(err, store.ErrInvalidAccount) {
		writeError(w, http.StatusBadRequest, "invalid user details")
		return
	}
	if err != nil {
		a.logger.Error("create user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not create user")
		return
	}
	_ = a.store.AddAudit(r.Context(), actor.ID, "user.created", "user", profile.ID, nil, map[string]any{"role": profile.Role, "email": profile.Email})
	writeJSON(w, http.StatusCreated, map[string]any{"user": profile})
}

func (a *API) patchUser(w http.ResponseWriter, r *http.Request) {
	actor := currentUser(r)
	if !a.authorizeGlobal(w, actor, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	targetID := r.PathValue("id")
	var request struct {
		Role     *string `json:"role"`
		IsActive *bool   `json:"isActive"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if targetID == actor.ID && request.Role != nil {
		writeError(w, http.StatusForbidden, "you cannot change your own role")
		return
	}
	if targetID == actor.ID && request.IsActive != nil && !*request.IsActive {
		writeError(w, http.StatusForbidden, "you cannot deactivate your own account")
		return
	}
	patch := store.UserPatch{IsActive: request.IsActive}
	if request.Role != nil {
		role := strings.ToUpper(strings.TrimSpace(*request.Role))
		patch.Role = &role
	}
	before, _ := a.store.ProfileForUser(r.Context(), targetID, "")
	profile, err := a.store.UpdateUser(r.Context(), actor.ID, targetID, patch)
	if errors.Is(err, store.ErrInvalidRole) {
		writeError(w, http.StatusBadRequest, "role must be ADMIN, PROJECT_MANAGER, or USER")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one active admin is required")
		return
	}
	if errors.Is(err, store.ErrInvalidAccount) {
		writeError(w, http.StatusBadRequest, "no fields to update")
		return
	}
	if err != nil {
		a.logger.Error("update user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update user")
		return
	}
	_ = a.store.AddAudit(r.Context(), actor.ID, "user.updated", "user", targetID,
		map[string]any{"role": before.Role, "isActive": before.IsActive},
		map[string]any{"role": profile.Role, "isActive": profile.IsActive})
	writeJSON(w, http.StatusOK, map[string]any{"user": profile})
}

func (a *API) purgeUsers(w http.ResponseWriter, r *http.Request) {
	actor := currentUser(r)
	if actor.Role != permissions.RoleAdmin || actor.Email != "demo@taskflow.local" {
		writeError(w, http.StatusForbidden, "demo admin only")
		return
	}
	if r.Header.Get("X-Taskflow-Maintenance") != "purge-demo-only" {
		writeError(w, http.StatusForbidden, "maintenance confirmation required")
		return
	}
	count, err := a.store.PurgeUsersExcept(r.Context(), "demo@taskflow.local")
	if err != nil {
		a.logger.Error("purge users", "error", err)
		writeError(w, http.StatusInternalServerError, "could not purge users")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"deleted": count})
}

func (a *API) deleteUser(w http.ResponseWriter, r *http.Request) {
	actor := currentUser(r)
	if !a.authorizeGlobal(w, actor, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	targetID := r.PathValue("id")
	if targetID == actor.ID {
		writeError(w, http.StatusForbidden, "you cannot deactivate your own account")
		return
	}
	inactive := false
	profile, err := a.store.UpdateUser(r.Context(), actor.ID, targetID, store.UserPatch{IsActive: &inactive})
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "user not found")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one active admin is required")
		return
	}
	if err != nil {
		a.logger.Error("deactivate user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not deactivate user")
		return
	}
	_ = a.store.AddAudit(r.Context(), actor.ID, "user.deactivated", "user", targetID, nil, map[string]any{"isActive": profile.IsActive})
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) replaceUserBoards(w http.ResponseWriter, r *http.Request) {
	actor := currentUser(r)
	if !a.authorizeGlobal(w, actor, permissions.ActionUserManage, permissions.Resource{}) {
		return
	}
	targetID := r.PathValue("id")
	var request struct {
		BoardIDs []string `json:"boardIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	seen := make(map[string]bool, len(request.BoardIDs))
	boardIDs := make([]string, 0, len(request.BoardIDs))
	for _, boardID := range request.BoardIDs {
		boardID = strings.TrimSpace(boardID)
		if boardID == "" || seen[boardID] {
			continue
		}
		access, err := a.store.BoardAccessContext(r.Context(), actor.ID, boardID)
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusBadRequest, "one or more boards were not found")
			return
		}
		if err != nil {
			a.logger.Error("check board", "error", err)
			writeError(w, http.StatusInternalServerError, "could not check board")
			return
		}
		if access.Kind == permissions.BoardKindPersonal {
			writeError(w, http.StatusForbidden, "personal boards are private and cannot be assigned")
			return
		}
		seen[boardID] = true
		boardIDs = append(boardIDs, boardID)
	}
	if err := a.store.ReplaceUserBoards(r.Context(), actor.ID, targetID, boardIDs); err != nil {
		a.logger.Error("replace user boards", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update board memberships")
		return
	}
	_ = a.store.AddAudit(r.Context(), actor.ID, "user.boards_replaced", "user", targetID, nil, map[string]any{"boardIds": boardIDs})
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) listAudit(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	if !a.authorizeGlobal(w, user, permissions.ActionAuditView, permissions.Resource{}) {
		return
	}
	entries, err := a.store.ListAudit(r.Context(), 200)
	if err != nil {
		a.logger.Error("list audit", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load audit log")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"audit": entries})
}
