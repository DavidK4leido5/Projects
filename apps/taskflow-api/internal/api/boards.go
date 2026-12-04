package api

import (
	"errors"
	"net/http"
	"strings"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

func (a *API) bootstrap(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	boards, err := a.store.ListBoards(r.Context())
	if err != nil {
		a.logger.Error("list boards", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load boards")
		return
	}
	tasks, err := a.store.ListTasks(r.Context())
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
	writeJSON(w, http.StatusOK, map[string]any{"boards": boards, "tasks": tasks, "labels": labels, "user": user})
}

func (a *API) listBoards(w http.ResponseWriter, r *http.Request) {
	boards, err := a.store.ListBoards(r.Context())
	if err != nil {
		a.logger.Error("list boards", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load boards")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"boards": boards})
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
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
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
	writeJSON(w, http.StatusOK, map[string]any{"board": board})
}

func (a *API) deleteBoard(w http.ResponseWriter, r *http.Request) {
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing board id")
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
	task, err := a.store.TaskByID(r.Context(), r.PathValue("id"))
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
	var request struct {
		LabelIDs []string `json:"labelIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := a.store.SetTaskLabels(r.Context(), r.PathValue("id"), request.LabelIDs); err != nil {
		a.logger.Error("set task labels", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update labels")
		return
	}
	a.getTask(w, r)
}

func (a *API) setTaskAssignees(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	var request struct {
		UserIDs []string `json:"userIds"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	assignees := make([]model.Assignee, 0, len(request.UserIDs))
	for _, userID := range request.UserIDs {
		if userID == user.ID {
			assignees = append(assignees, model.Assignee{UserID: user.ID, Email: user.Email})
		}
	}
	if err := a.store.SetTaskAssignees(r.Context(), r.PathValue("id"), assignees); err != nil {
		a.logger.Error("set task assignees", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update assignees")
		return
	}
	a.getTask(w, r)
}

func (a *API) addChecklistItem(w http.ResponseWriter, r *http.Request) {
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
	item, err := a.store.AddChecklistItem(r.Context(), r.PathValue("id"), label)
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
	item, err := a.store.UpdateChecklistItem(r.Context(), r.PathValue("id"), request.Label, request.Completed)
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
	err := a.store.DeleteChecklistItem(r.Context(), r.PathValue("id"))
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
	var request struct {
		IDs []string `json:"ids"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if err := a.store.ReorderChecklist(r.Context(), r.PathValue("id"), request.IDs); err != nil {
		a.logger.Error("reorder checklist", "error", err)
		writeError(w, http.StatusInternalServerError, "could not reorder checklist")
		return
	}
	a.getTask(w, r)
}

func (a *API) listComments(w http.ResponseWriter, r *http.Request) {
	comments, err := a.store.ListComments(r.Context(), r.PathValue("id"))
	if err != nil {
		a.logger.Error("list comments", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load comments")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"comments": comments})
}

func (a *API) createComment(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	var request struct {
		Body string `json:"body"`
	}
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	body := strings.TrimSpace(request.Body)
	if body == "" || len(body) > 4000 {
		writeError(w, http.StatusBadRequest, "comment is required and must be 4000 characters or fewer")
		return
	}
	comment, err := a.store.CreateComment(r.Context(), model.Comment{
		TaskID: r.PathValue("id"), AuthorID: user.ID, AuthorEmail: user.Email, Body: body,
	})
	if err != nil {
		a.logger.Error("create comment", "error", err)
		writeError(w, http.StatusInternalServerError, "could not add comment")
		return
	}
	writeJSON(w, http.StatusCreated, map[string]any{"comment": comment})
}
