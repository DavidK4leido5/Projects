package api

import (
	"errors"
	"html"
	"net/http"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func (a *API) taskThread(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{}); !ok {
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
	user := currentUser(r)
	commentID := r.PathValue("id")
	comment, err := a.store.CommentContext(r.Context(), commentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return
	}
	if err != nil {
		a.logger.Error("load comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load comment")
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
	resource := permissions.Resource{CommentAuthorID: comment.AuthorID}
	if request.PlainText != nil {
		action := permissions.ActionCommentUpdateOwn
		if comment.AuthorID != user.ID {
			action = permissions.ActionCommentUpdateAny
		}
		if _, ok := a.authorizeTaskAction(r.Context(), w, user, comment.TaskID, action, resource); !ok {
			return
		}
	}
	if request.Resolved != nil {
		action := permissions.ActionCommentResolveOwn
		if comment.AuthorID != user.ID {
			action = permissions.ActionCommentResolveAny
		}
		if _, ok := a.authorizeTaskAction(r.Context(), w, user, comment.TaskID, action, resource); !ok {
			return
		}
	}
	if request.AssigneeID.Set {
		if _, ok := a.authorizeTaskAction(r.Context(), w, user, comment.TaskID, permissions.ActionCommentAssign, resource); !ok {
			return
		}
	}
	if request.Pinned != nil {
		if _, ok := a.authorizeTaskAction(r.Context(), w, user, comment.TaskID, permissions.ActionCommentPin, resource); !ok {
			return
		}
	}
	var mentionIDs []string
	var mentionEveryone bool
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
		// Mentions are derived from the sanitized HTML so an edit to add a
		// mention can be diffed against the stored mentions.
		mentionIDs, mentionEveryone = mentionIDsFromCommentHTML(htmlBody)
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
	err = a.store.UpdateThreadComment(r.Context(), commentID, user.ID, store.UpdateCommentInput{
		BodyHTML: request.BodyHTML, PlainText: request.PlainText,
		MentionIDs: mentionIDs, MentionEveryone: mentionEveryone, NotificationEmailEnabled: a.config.NotificationEmailEnabled,
		Resolved: request.Resolved, AssigneeSet: request.AssigneeID.Set,
		AssigneeID: request.AssigneeID.Value, Pinned: request.Pinned,
	})
	if errors.Is(err, store.ErrInvalidComment) {
		writeError(w, http.StatusBadRequest, "invalid mention or comment")
		return
	}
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
	user := currentUser(r)
	commentID := r.PathValue("id")
	comment, err := a.store.CommentContext(r.Context(), commentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "comment not found")
		return
	}
	if err != nil {
		a.logger.Error("load comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load comment")
		return
	}
	action := permissions.ActionCommentDeleteOwn
	if comment.AuthorID != user.ID {
		action = permissions.ActionCommentDeleteAny
	}
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, comment.TaskID, action, permissions.Resource{CommentAuthorID: comment.AuthorID}); !ok {
		return
	}
	err = a.store.DeleteThreadComment(r.Context(), commentID, user.ID)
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
	user := currentUser(r)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{}); !ok {
		return
	}
	read, err := a.store.TaskReadState(r.Context(), user.ID, taskID)
	if err != nil {
		a.logger.Error("load read state", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load read state")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lastReadAt": read.LastReadAt, "lastReadSeq": read.LastReadSeq})
}

type markTaskReadRequest struct {
	LastCommentID string `json:"lastCommentId"`
}

// parseMarkTaskReadRequest reads the optional mark-read body. An empty body or
// an empty lastCommentId means "mark the latest comment in the task".
func parseMarkTaskReadRequest(r *http.Request) (string, error) {
	var request markTaskReadRequest
	if err := decodeOptionalJSON(r, &request); err != nil {
		return "", err
	}
	return strings.TrimSpace(request.LastCommentID), nil
}

func (a *API) markTaskRead(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{}); !ok {
		return
	}
	lastCommentID, err := parseMarkTaskReadRequest(r)
	if err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	read, err := a.store.MarkTaskRead(r.Context(), user.ID, taskID, lastCommentID)
	if errors.Is(err, store.ErrInvalidReadComment) {
		writeError(w, http.StatusBadRequest, "lastCommentId must be a comment on this task")
		return
	}
	if err != nil {
		a.logger.Error("mark task read", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update read state")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"lastReadAt": read.LastReadAt, "lastReadSeq": read.LastReadSeq})
}

func (a *API) listWatchers(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{})
	if !ok {
		return
	}
	if taskContext.BoardKind == permissions.BoardKindPersonal {
		writeError(w, http.StatusForbidden, "watchers are not available on personal boards")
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
	user := currentUser(r)
	taskID := r.PathValue("id")
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{})
	if !ok {
		return
	}
	if taskContext.BoardKind == permissions.BoardKindPersonal {
		writeError(w, http.StatusForbidden, "watchers are not available on personal boards")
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
	user := currentUser(r)
	taskID := r.PathValue("id")
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{})
	if !ok {
		return
	}
	if taskContext.BoardKind == permissions.BoardKindPersonal {
		writeError(w, http.StatusForbidden, "watchers are not available on personal boards")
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
	user := currentUser(r)
	taskID := r.PathValue("id")
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskView, permissions.Resource{}); !ok {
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
	user := currentUser(r)
	taskID := r.PathValue("id")
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{ChangedFields: []string{"attachments"}})
	if !ok {
		return
	}
	boardID := taskContext.BoardID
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
	user := currentUser(r)
	attachmentID := r.PathValue("id")
	attachment, err := a.store.AttachmentContext(r.Context(), attachmentID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "attachment not found")
		return
	}
	if err != nil {
		a.logger.Error("load attachment access", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check attachment access")
		return
	}
	// Attachment changes follow the task update rule, so a USER may only manage
	// attachments on a personal board they own or on a task assigned to them.
	if _, ok := a.authorizeTaskAction(r.Context(), w, user, attachment.TaskID, permissions.ActionTaskUpdate, permissions.Resource{
		ChangedFields: []string{"attachments"},
	}); !ok {
		return
	}
	// The uploader may delete their own file. Otherwise only ADMIN and
	// PROJECT_MANAGER members of the board may moderate attachments.
	if attachment.UploadedBy != user.ID && user.Role != permissions.RoleAdmin && user.Role != permissions.RoleProjectManager {
		writeError(w, http.StatusForbidden, "only the uploader or a board manager can delete this attachment")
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
