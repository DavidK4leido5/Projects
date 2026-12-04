package api

import (
	"context"
	"errors"
	"net/http"

	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func (a *API) authorizeBoard(ctx context.Context, w http.ResponseWriter, userID, boardID, minimum string) (string, bool) {
	role, err := a.store.BoardAccess(ctx, userID, boardID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board not found")
		return "", false
	}
	if errors.Is(err, store.ErrForbidden) {
		writeError(w, http.StatusForbidden, "you do not have access to this board")
		return "", false
	}
	if err != nil {
		a.logger.Error("check board access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check board access")
		return "", false
	}
	if !store.RoleAllows(role, minimum) {
		writeError(w, http.StatusForbidden, "this action requires a higher board role")
		return "", false
	}
	return role, true
}

func (a *API) authorizeTask(ctx context.Context, w http.ResponseWriter, userID, taskID, minimum string) (string, string, bool) {
	boardID, err := a.store.TaskBoardID(ctx, taskID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "task not found")
		return "", "", false
	}
	if err != nil {
		a.logger.Error("find task board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check task access")
		return "", "", false
	}
	role, ok := a.authorizeBoard(ctx, w, userID, boardID, minimum)
	return boardID, role, ok
}

func (a *API) authorizeComment(ctx context.Context, w http.ResponseWriter, userID, commentID, minimum string) (store.CommentContext, string, bool) {
	comment, err := a.store.CommentContext(ctx, commentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return store.CommentContext{}, "", false
	}
	if err != nil {
		a.logger.Error("find comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check comment access")
		return store.CommentContext{}, "", false
	}
	role, ok := a.authorizeBoard(ctx, w, userID, comment.BoardID, minimum)
	return comment, role, ok
}

func (a *API) authorizeAttachment(ctx context.Context, w http.ResponseWriter, userID, attachmentID, minimum string) (store.AttachmentContext, string, bool) {
	attachment, err := a.store.AttachmentContext(ctx, attachmentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "attachment not found")
		return store.AttachmentContext{}, "", false
	}
	if err != nil {
		a.logger.Error("find attachment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check attachment access")
		return store.AttachmentContext{}, "", false
	}
	role, ok := a.authorizeBoard(ctx, w, userID, attachment.BoardID, minimum)
	return attachment, role, ok
}
