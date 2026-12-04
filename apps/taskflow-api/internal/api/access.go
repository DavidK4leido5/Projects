package api

import (
	"context"
	"errors"
	"net/http"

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
	_, isMember, exists, err := a.store.BoardMembership(ctx, user.ID, boardID)
	if errors.Is(err, store.ErrNotFound) || !exists {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	if err != nil {
		a.logger.Error("check board access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check board access")
		return false
	}
	if user.Role != permissions.RoleAdmin && !isMember {
		writeError(w, http.StatusNotFound, "board not found")
		return false
	}
	resource.BoardID = boardID
	resource.IsMember = isMember
	if !a.authorizeGlobal(w, user, action, resource) {
		return false
	}
	return true
}

func (a *API) authorizeTaskAction(ctx context.Context, w http.ResponseWriter, user auth.User, taskID, action string, resource permissions.Resource) (store.TaskAccessContext, bool) {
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
	if !a.authorizeBoardAction(ctx, w, user, task.BoardID, action, resource) {
		return store.TaskAccessContext{}, false
	}
	return task, true
}

func (a *API) authorizeCommentAction(ctx context.Context, w http.ResponseWriter, user auth.User, commentID, action string, resource permissions.Resource) (store.CommentContext, bool) {
	comment, err := a.store.CommentContext(ctx, commentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return store.CommentContext{}, false
	}
	if err != nil {
		a.logger.Error("load comment access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check comment access")
		return store.CommentContext{}, false
	}
	resource.CommentAuthorID = comment.AuthorID
	if !a.authorizeBoardAction(ctx, w, user, comment.BoardID, action, resource) {
		return store.CommentContext{}, false
	}
	return comment, true
}

func (a *API) authorizeAttachmentAction(ctx context.Context, w http.ResponseWriter, user auth.User, attachmentID, action string) (store.AttachmentContext, bool) {
	attachment, err := a.store.AttachmentContext(ctx, attachmentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "attachment not found")
		return store.AttachmentContext{}, false
	}
	if err != nil {
		a.logger.Error("load attachment access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check attachment access")
		return store.AttachmentContext{}, false
	}
	resource := permissions.Resource{}
	if !a.authorizeBoardAction(ctx, w, user, attachment.BoardID, action, resource) {
		return store.AttachmentContext{}, false
	}
	return attachment, true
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
