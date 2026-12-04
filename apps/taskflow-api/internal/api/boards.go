package api

import (
	"errors"
	"html"
	"net/http"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/model"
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
	labels, err := a.store.ListLabels(r.Context())
	if err != nil {
		a.logger.Error("list labels", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load labels")
		return
	}
	members, err := a.store.WorkspaceMembers(r.Context())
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
	members, err := a.store.WorkspaceMembers(r.Context())
	if err != nil {
		a.logger.Error("list workspace members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"members": members})
}

func (a *API) patchWorkspaceMemberRole(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	role, err := a.store.WorkspaceRole(r.Context(), user.ID)
	if err != nil {
		a.logger.Error("load workspace role", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check workspace role")
		return
	}
	if role != "admin" {
		writeError(w, http.StatusForbidden, "workspace admin is required")
		return
	}
	var request struct {
		Role string `json:"role"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	profile, err := a.store.UpdateWorkspaceMemberRole(r.Context(), r.PathValue("userId"), request.Role)
	if errors.Is(err, store.ErrInvalidWorkspaceRole) {
		writeError(w, http.StatusBadRequest, "role must be admin or member")
		return
	}
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "member not found")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one workspace admin is required")
		return
	}
	if err != nil {
		a.logger.Error("update workspace member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update member")
		return
	}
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
	members, err := a.store.WorkspaceMembers(r.Context())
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

func (a *API) createBoard(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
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
	if request.Kind != "personal" && request.Kind != "team" && request.Kind != "project" {
		writeError(w, http.StatusBadRequest, "invalid board kind")
		return
	}
	board, err := a.store.CreateBoard(r.Context(), model.Board{
		Name: request.Name, Description: strings.TrimSpace(request.Description), Kind: request.Kind,
		Tint: request.Tint, Icon: request.Icon, Pinned: request.Pinned, Archived: request.Archived, CreatedBy: user.ID,
	})
	if err != nil {
		a.logger.Error("create board", "error", err)
		writeError(w, http.StatusInternalServerError, "could not create board")
		return
	}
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

func (a *API) patchBoard(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
		return
	}
	role, ok := a.authorizeBoard(r.Context(), w, user.ID, id, "admin")
	if !ok {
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
	if request.Kind != nil && *request.Kind != "personal" && *request.Kind != "team" && *request.Kind != "project" {
		writeError(w, http.StatusBadRequest, "invalid board kind")
		return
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
	board.Role = role
	if count, countErr := a.store.BoardMemberCount(r.Context(), id); countErr == nil {
		board.MemberCount = count
	}
	writeJSON(w, http.StatusOK, map[string]any{"board": board})
}

func (a *API) deleteBoard(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
		return
	}
	if _, ok := a.authorizeBoard(r.Context(), w, user.ID, id, "admin"); !ok {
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
	w.WriteHeader(http.StatusNoContent)
}

func (a *API) listBoardMembers(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if _, ok := a.authorizeBoard(r.Context(), w, user.ID, id, "viewer"); !ok {
		return
	}
	members, err := a.store.BoardMembers(r.Context(), id)
	if err != nil {
		a.logger.Error("list board members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board members")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"members": members})
}

func (a *API) addBoardMember(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	boardID := r.PathValue("id")
	if _, ok := a.authorizeBoard(r.Context(), w, user.ID, boardID, "admin"); !ok {
		return
	}
	var request struct {
		UserID string `json:"userId"`
		Role   string `json:"role"`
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
	exists, err := a.store.WorkspaceUserExists(r.Context(), request.UserID)
	if err != nil {
		a.logger.Error("check workspace user", "error", err)
		writeError(w, http.StatusInternalServerError, "could not check user")
		return
	}
	if !exists {
		writeError(w, http.StatusBadRequest, "user is not a workspace member")
		return
	}
	if request.Role == "" {
		request.Role = "member"
	}
	member, err := a.store.UpsertBoardMember(r.Context(), boardID, request.UserID, request.Role)
	if errors.Is(err, store.ErrInvalidBoardRole) {
		writeError(w, http.StatusBadRequest, "role must be admin, member, or viewer")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one board admin is required")
		return
	}
	if err != nil {
		a.logger.Error("add board member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add board member")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"member": member})
}

func (a *API) patchBoardMember(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	boardID := r.PathValue("id")
	if _, ok := a.authorizeBoard(r.Context(), w, user.ID, boardID, "admin"); !ok {
		return
	}
	var request struct {
		Role string `json:"role"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	member, err := a.store.UpsertBoardMember(r.Context(), boardID, r.PathValue("userId"), request.Role)
	if errors.Is(err, store.ErrInvalidBoardRole) {
		writeError(w, http.StatusBadRequest, "role must be admin, member, or viewer")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one board admin is required")
		return
	}
	if err != nil {
		a.logger.Error("update board member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update board member")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"member": member})
}

func (a *API) removeBoardMember(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	boardID := r.PathValue("id")
	if _, ok := a.authorizeBoard(r.Context(), w, user.ID, boardID, "admin"); !ok {
		return
	}
	err := a.store.RemoveBoardMember(r.Context(), boardID, r.PathValue("userId"))
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "board member not found")
		return
	}
	if errors.Is(err, store.ErrLastAdmin) {
		writeError(w, http.StatusConflict, "at least one board admin is required")
		return
	}
	if err != nil {
		a.logger.Error("remove board member", "error", err)
		writeError(w, http.StatusInternalServerError, "could not remove board member")
		return
	}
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
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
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
	writeJSON(w, http.StatusOK, map[string]any{"task": task})
}

func (a *API) setTaskLabels(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	boardID, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member")
	if !ok {
		return
	}
	var request struct {
		UserIDs []string `json:"userIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	members, err := a.store.BoardMembers(r.Context(), boardID)
	if err != nil {
		a.logger.Error("load board members", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load board members")
		return
	}
	byID := make(map[string]model.BoardMember, len(members))
	for _, member := range members {
		byID[member.UserID] = member
	}
	assignees := make([]model.Assignee, 0, len(request.UserIDs))
	for _, userID := range request.UserIDs {
		member, exists := byID[userID]
		if !exists {
			writeError(w, http.StatusBadRequest, "assignee must be a board member")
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
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
	Label     *string `json:"label"`
	Completed *bool   `json:"completed"`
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
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
	item, err := a.store.UpdateChecklistItem(r.Context(), itemID, request.Label, request.Completed, user.ID, user.Email)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "checklist item not found")
		return
	}
	if err != nil {
		a.logger.Error("update checklist item", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update checklist item")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"item": item})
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
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "viewer"); !ok {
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
	MentionIDs  []string                   `json:"mentionIds"`
	Attachments []commentAttachmentRequest `json:"attachments"`
	Kind        string                     `json:"kind"`
	Title       string                     `json:"title"`
}

func (a *API) createComment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	taskID := r.PathValue("id")
	if _, _, ok := a.authorizeTask(r.Context(), w, user.ID, taskID, "member"); !ok {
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
		MentionIDs: request.MentionIDs, Attachments: attachments,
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
