package api

import (
	"errors"
	"html"
	"net/http"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func (a *API) taskThread(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
		return
	}
	thread, err := a.store.Thread(r.Context(), taskID, user.ID)
	if err != nil {
		a.logger.Error("load thread", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load discussion")
		return
	}
	writeJSON(w, http.StatusOK, thread)
}

func (a *API) patchComment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	commentID := r.PathValue("id")
	comment, role, ok := a.authorizeComment(r.Context(), w, user.ID, commentID, "member")
	if !ok {
		return
	}
	var request struct {
		BodyHTML   *string        `json:"bodyHtml"`
		PlainText  *string        `json:"plainText"`
		Resolved   *bool          `json:"resolved"`
		AssigneeID nullableString `json:"assigneeId"`
		Pinned     *bool          `json:"pinned"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if (request.BodyHTML == nil) != (request.PlainText == nil) {
		writeError(w, http.StatusBadRequest, "bodyHtml and plainText must be provided together")
		return
	}
	if request.PlainText != nil {
		plain := strings.TrimSpace(*request.PlainText)
		if plain == "" || len(plain) > 20000 {
			writeError(w, http.StatusBadRequest, "comment text is required and must be 20000 characters or fewer")
			return
		}
		htmlBody := *request.BodyHTML
		if strings.TrimSpace(htmlBody) == "" {
			htmlBody = "<p>" + html.EscapeString(plain) + "</p>"
		}
		htmlBody = sanitizeHTML(htmlBody)
		if len(htmlBody) > 100000 {
			writeError(w, http.StatusBadRequest, "comment HTML is too long")
			return
		}
		request.PlainText = &plain
		request.BodyHTML = &htmlBody
	}
	if request.AssigneeID.Set && request.AssigneeID.Value != nil {
		members, err := a.store.BoardMembers(r.Context(), comment.BoardID)
		if err != nil {
			a.logger.Error("load board members", "error", err)
			writeError(w, http.StatusInternalServerError, "could not load board members")
			return
		}
		found := false
		for _, member := range members {
			if member.UserID == *request.AssigneeID.Value {
				found = true
				break
			}
		}
		if !found {
			writeError(w, http.StatusBadRequest, "assignee must be a board member")
			return
		}
	}
	err := a.store.UpdateThreadComment(r.Context(), commentID, user.ID, role, store.UpdateCommentInput{
		BodyHTML: request.BodyHTML, PlainText: request.PlainText,
		Resolved: request.Resolved, AssigneeSet: request.AssigneeID.Set,
		AssigneeID: request.AssigneeID.Value, Pinned: request.Pinned,
	})
	if errors.Is(err, store.ErrForbidden) {
		writeError(w, http.StatusForbidden, "only the author can edit text and only admins can resolve, assign, or pin")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return
	}
	if err != nil {
		a.logger.Error("update comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update comment")
		return
	}
	updated, err := a.store.CommentByID(r.Context(), comment.TaskID, commentID, user.ID)
	if err != nil {
		a.logger.Error("load updated comment", "error", err)
		writeError(w, http.StatusInternalServerError, "comment updated but could not be loaded")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"comment": updated})
}

func (a *API) deleteComment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	commentID := r.PathValue("id")
	_, role, ok := a.authorizeComment(r.Context(), w, user.ID, commentID, "member")
	if !ok {
		return
	}
	err := a.store.DeleteThreadComment(r.Context(), commentID, user.ID, role)
	if errors.Is(err, store.ErrForbidden) {
		writeError(w, http.StatusForbidden, "only the author or a board admin can delete this comment")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return
	}
	if err != nil {
		a.logger.Error("delete comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not delete comment")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) getTaskRead(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
		return
	}
	readAt, err := a.store.TaskReadAt(r.Context(), user.ID, taskID)
	if err != nil {
		a.logger.Error("load read state", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load read state")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lastReadAt": readAt})
}

func (a *API) markTaskRead(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
		return
	}
	readAt, err := a.store.MarkTaskRead(r.Context(), user.ID, taskID)
	if err != nil {
		a.logger.Error("mark task read", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update read state")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lastReadAt": readAt})
}

func (a *API) listWatchers(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
		return
	}
	watchers, err := a.store.Watchers(r.Context(), taskID)
	if err != nil {
		a.logger.Error("list watchers", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load watchers")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"watchers": watchers})
}

func (a *API) watchTask(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
		return
	}
	if err := a.store.WatchTask(r.Context(), taskID, user.ID); err != nil {
		a.logger.Error("watch task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not watch task")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"watching": true})
}

func (a *API) unwatchTask(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
		return
	}
	if err := a.store.UnwatchTask(r.Context(), taskID, user.ID); err != nil {
		a.logger.Error("unwatch task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not unwatch task")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"watching": false})
}

func (a *API) listTaskAttachments(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
		return
	}
	attachments, err := a.store.ListTaskAttachments(r.Context(), taskID)
	if err != nil {
		a.logger.Error("list task attachments", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load attachments")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"attachments": attachments})
}

func (a *API) addTaskAttachment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	boardID, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member")
	if !ok {
		return
	}
	var request commentAttachmentRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	attachment, err := a.store.AddTaskAttachment(r.Context(), taskID, boardID, user.ID, user.Email, store.CommentAttachmentInput{
		StoragePath: strings.TrimSpace(request.StoragePath),
		FileName:    strings.TrimSpace(request.FileName),
		MimeType:    strings.ToLower(strings.TrimSpace(request.MimeType)),
		SizeBytes:   request.SizeBytes,
		Width:       request.Width,
		Height:      request.Height,
		DurationSec: request.DurationSec,
	})
	if errors.Is(err, store.ErrInvalidAttachment) {
		writeError(w, http.StatusBadRequest, "invalid attachment")
		return
	}
	if err != nil {
		a.logger.Error("add task attachment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add attachment")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"attachment": attachment})
}

func (a *API) deleteAttachment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	attachmentID := r.PathValue("id")
	attachment, role, ok := a.authorizeAttachment(r.Context(), w, user.ID, attachmentID, "member")
	if !ok {
		return
	}
	if attachment.UploadedBy != user.ID && role != "admin" {
		writeError(w, http.StatusForbidden, "only the uploader or a board admin can delete this attachment")
		return
	}
	if err := a.store.DeleteAttachment(r.Context(), attachmentID, user.ID, user.Email); err != nil {
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusNotFound, "attachment not found")
			return
		}
		a.logger.Error("delete attachment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not delete attachment")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
