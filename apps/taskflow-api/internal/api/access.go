package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/google/uuid"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func currentUser(r *http.Request) auth.User {
	user, _ := r.Context().Value(userKey).(auth.User)
	return user
}

func policyUser(user auth.User) permissions.User {
	return permissions.User{ID: user.ID, Role: user.Role, IsActive: user.IsActive}
}

func (a *API) authorizeGlobal(w http.ResponseWriter, user auth.User, action string, resource permissions.Resource) bool {
	if err := permissions.AssertCan(policyUser(user), action, resource); err != nil {
		_ = a.store.AddAudit(context.Background(), user.ID, "rbac.denied", "action", action, nil, map[string]any{"action": action})
		writeError(w, http.StatusForbidden, "You do not have permission to do that")
		return false
	}
	return true
}

func (a *API) authorizeBoardAction(ctx context.Context, w http.ResponseWriter, user auth.User, boardID, action string, resource permissions.Resource) bool {
	if _, err := uuid.Parse(boardID); err != nil {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	access, err := a.store.BoardAccessContext(ctx, user.ID, boardID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	if err != nil {
		a.logger.Error("check board access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check board access")
		return false
	}
	isPersonal := access.Kind == permissions.BoardKindPersonal
	isOwner := isPersonal && access.CreatedBy == user.ID
	if isPersonal && !isOwner {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	if !isPersonal && user.Role != permissions.RoleAdmin && !access.IsMember {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	resource.BoardID = boardID
	resource.BoardKind = access.Kind
	resource.IsBoardOwner = isOwner
	resource.IsMember = access.IsMember
	if !a.authorizeGlobal(w, user, action, resource) {
		return false
	}
	return true
}

func (a *API) authorizeTaskAction(ctx context.Context, w http.ResponseWriter, user auth.User, taskID, action string, resource permissions.Resource) (store.TaskAccessContext, bool) {
	if _, err := uuid.Parse(taskID); err != nil {
		writeError(w, http.StatusNotFound, "task not found")
		return store.TaskAccessContext{}, false
	}
	task, err := a.store.TaskAccessContext(ctx, taskID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "task not found")
		return store.TaskAccessContext{}, false
	}
	if err != nil {
		a.logger.Error("load task access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check task access")
		return store.TaskAccessContext{}, false
	}
	resource.CurrentAssigneeIDs = task.AssigneeIDs
	resource.IsAssignee = containsString(task.AssigneeIDs, user.ID)
	resource.TaskCreatedBy = task.TaskCreatedBy
	if !a.authorizeBoardAction(ctx, w, user, task.BoardID, action, resource) {
		return store.TaskAccessContext{}, false
	}
	return task, true
}

func difference(values []string, excluded string) []string {
	out := make([]string, 0, len(values))
	for _, value := range values {
		if value != excluded {
			out = append(out, value)
		}
	}
	return out
}

func containsString(values []string, target string) bool {
	for _, value := range values {
		if value == target {
			return true
		}
	}
	return false
}
