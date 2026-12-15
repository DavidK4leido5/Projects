package api

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/mail"
	"strings"
	"time"

	"github.com/davidk4leido5/taskflow-api/internal/auth"
	"github.com/davidk4leido5/taskflow-api/internal/config"
	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"github.com/davidk4leido5/taskflow-api/internal/storage"
	"github.com/davidk4leido5/taskflow-api/internal/store"
)

type API struct {
	store   *store.Store
	auth    *auth.Authenticator
	config  config.Config
	logger  *slog.Logger
	storage *storage.Client
}

func New(storeClient *store.Store, authenticator *auth.Authenticator, cfg config.Config, logger *slog.Logger) *API {
	return &API{
		store: storeClient, auth: authenticator, config: cfg, logger: logger,
		storage: storage.New(cfg.SupabaseURL, cfg.SupabaseSecret),
	}
}

func (a *API) Router() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", a.health)
	mux.HandleFunc("GET /readyz", a.health)
	mux.Handle("GET /api/me", a.requireUser(http.HandlerFunc(a.me)))
	mux.Handle("GET /api/users", a.requireUser(http.HandlerFunc(a.listUsers)))
	mux.Handle("POST /api/users", a.requireUser(http.HandlerFunc(a.createUser)))
	mux.Handle("PATCH /api/users/{id}", a.requireUser(http.HandlerFunc(a.patchUser)))
	mux.Handle("DELETE /api/users/{id}", a.requireUser(http.HandlerFunc(a.deleteUser)))
	mux.Handle("PUT /api/users/{id}/boards", a.requireUser(http.HandlerFunc(a.replaceUserBoards)))
	mux.Handle("GET /api/audit", a.requireUser(http.HandlerFunc(a.listAudit)))
	mux.Handle("GET /api/bootstrap", a.requireUser(http.HandlerFunc(a.bootstrap)))
	mux.Handle("GET /api/boards", a.requireUser(http.HandlerFunc(a.listBoards)))
	mux.Handle("POST /api/boards", a.requireUser(http.HandlerFunc(a.createBoard)))
	mux.Handle("GET /api/boards/{id}", a.requireUser(http.HandlerFunc(a.getBoard)))
	mux.Handle("PATCH /api/boards/{id}", a.requireUser(http.HandlerFunc(a.patchBoard)))
	mux.Handle("DELETE /api/boards/{id}", a.requireUser(http.HandlerFunc(a.deleteBoard)))
	mux.Handle("GET /api/members", a.requireUser(http.HandlerFunc(a.listWorkspaceMembers)))
	mux.Handle("PATCH /api/workspace/members/{userId}", a.requireUser(http.HandlerFunc(a.patchWorkspaceMemberRole)))
	mux.Handle("GET /api/boards/{id}/members", a.requireUser(http.HandlerFunc(a.listBoardMembers)))
	mux.Handle("GET /api/boards/{id}/member-candidates", a.requireUser(http.HandlerFunc(a.listBoardMemberCandidates)))
	mux.Handle("POST /api/boards/{id}/members", a.requireUser(http.HandlerFunc(a.addBoardMember)))
	mux.Handle("DELETE /api/boards/{id}/members/{userId}", a.requireUser(http.HandlerFunc(a.removeBoardMember)))
	mux.Handle("GET /api/labels", a.requireUser(http.HandlerFunc(a.listLabels)))
	mux.Handle("GET /api/tasks", a.requireUser(http.HandlerFunc(a.listTasks)))
	mux.Handle("POST /api/tasks", a.requireUser(http.HandlerFunc(a.createTask)))
	mux.Handle("GET /api/tasks/{id}", a.requireUser(http.HandlerFunc(a.getTask)))
	mux.Handle("PATCH /api/tasks/{id}", a.requireUser(http.HandlerFunc(a.patchTask)))
	mux.Handle("POST /api/tasks/{id}/description-images", a.requireUser(http.HandlerFunc(a.registerDescriptionImage)))
	mux.Handle("DELETE /api/tasks/{id}", a.requireUser(http.HandlerFunc(a.deleteTask)))
	mux.Handle("PATCH /api/tasks/{id}/labels", a.requireUser(http.HandlerFunc(a.setTaskLabels)))
	mux.Handle("PATCH /api/tasks/{id}/assignees", a.requireUser(http.HandlerFunc(a.setTaskAssignees)))
	mux.Handle("POST /api/tasks/{id}/checklist", a.requireUser(http.HandlerFunc(a.addChecklistItem)))
	mux.Handle("POST /api/tasks/{id}/checklist/reorder", a.requireUser(http.HandlerFunc(a.reorderChecklist)))
	mux.Handle("PATCH /api/checklist/{id}", a.requireUser(http.HandlerFunc(a.patchChecklistItem)))
	mux.Handle("DELETE /api/checklist/{id}", a.requireUser(http.HandlerFunc(a.deleteChecklistItem)))
	mux.Handle("GET /api/tasks/{id}/comments", a.requireUser(http.HandlerFunc(a.listComments)))
	mux.Handle("POST /api/tasks/{id}/comments", a.requireUser(http.HandlerFunc(a.createComment)))
	mux.Handle("GET /api/tasks/{id}/thread", a.requireUser(http.HandlerFunc(a.taskThread)))
	mux.Handle("PATCH /api/comments/{id}", a.requireUser(http.HandlerFunc(a.patchComment)))
	mux.Handle("DELETE /api/comments/{id}", a.requireUser(http.HandlerFunc(a.deleteComment)))
	mux.Handle("GET /api/tasks/{id}/read", a.requireUser(http.HandlerFunc(a.getTaskRead)))
	mux.Handle("POST /api/tasks/{id}/read", a.requireUser(http.HandlerFunc(a.markTaskRead)))
	mux.Handle("GET /api/tasks/{id}/watchers", a.requireUser(http.HandlerFunc(a.listWatchers)))
	mux.Handle("POST /api/tasks/{id}/watch", a.requireUser(http.HandlerFunc(a.watchTask)))
	mux.Handle("DELETE /api/tasks/{id}/watch", a.requireUser(http.HandlerFunc(a.unwatchTask)))
	mux.Handle("GET /api/tasks/{id}/attachments", a.requireUser(http.HandlerFunc(a.listTaskAttachments)))
	mux.Handle("POST /api/tasks/{id}/attachments", a.requireUser(http.HandlerFunc(a.addTaskAttachment)))
	mux.Handle("DELETE /api/attachments/{id}", a.requireUser(http.HandlerFunc(a.deleteAttachment)))
	return a.cors(mux)
}

type contextKey string

const userKey contextKey = "taskflow.user"

func (a *API) requireUser(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		header := r.Header.Get("Authorization")
		user, err := a.auth.Verify(header)
		if err != nil {
			writeError(w, http.StatusUnauthorized, err.Error())
			return
		}
		account, err := a.store.UserAccount(r.Context(), user.ID)
		if errors.Is(err, store.ErrNotFound) {
			writeError(w, http.StatusUnauthorized, "account not found")
			return
		}
		if err != nil {
			a.logger.Error("load account", "error", err)
			writeError(w, http.StatusInternalServerError, "could not load account")
			return
		}
		if !account.IsActive {
			writeError(w, http.StatusForbidden, "account is deactivated")
			return
		}
		if account.SessionsInvalidBefore != nil &&
			(user.IssuedAt.IsZero() || user.IssuedAt.Before(*account.SessionsInvalidBefore)) {
			writeError(w, http.StatusUnauthorized, "session has been invalidated")
			return
		}
		user.Email = account.Email
		user.Role = account.Role
		user.IsActive = account.IsActive
		next.ServeHTTP(w, r.WithContext(context.WithValue(r.Context(), userKey, user)))
	})
}

func (a *API) cors(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Strict-Transport-Security", "max-age=63072000; includeSubDomains")
		w.Header().Set("Content-Security-Policy", "default-src 'none'; frame-ancestors 'none'")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("Cache-Control", "no-store")
		}
		origin := r.Header.Get("Origin")
		if origin != "" && a.allowedOrigin(origin) {
			w.Header().Set("Access-Control-Allow-Origin", origin)
			w.Header().Set("Vary", "Origin")
			w.Header().Set("Access-Control-Allow-Headers", "Authorization, Content-Type")
			w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
			w.Header().Set("Access-Control-Max-Age", "600")
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (a *API) allowedOrigin(origin string) bool {
	for _, allowed := range a.config.CORSOrigins {
		if allowed == "*" || allowed == origin {
			return true
		}
	}
	return false
}

func (a *API) health(w http.ResponseWriter, r *http.Request) {
	ctx, cancel := context.WithTimeout(r.Context(), 2*time.Second)
	defer cancel()
	if err := a.store.Ping(ctx); err != nil {
		writeError(w, http.StatusServiceUnavailable, "database unavailable")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"ok": true})
}

func (a *API) me(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	profile, err := a.store.ProfileForUser(r.Context(), user.ID, user.Email)
	if err != nil {
		a.logger.Error("load profile", "error", err)
		writeError(w, http.StatusInternalServerError, "could not load profile")
		return
	}
	writeJSON(w, http.StatusOK, map[string]any{"user": profile})
}

func (a *API) listTasks(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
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
	writeJSON(w, http.StatusOK, map[string]any{"tasks": tasks})
}

// decorateTaskUnread sets HasUnreadComments on each task for userID with a
// single store query per response. Empty task lists skip the query.
func (a *API) decorateTaskUnread(ctx context.Context, userID string, tasks []model.Task) error {
	if len(tasks) == 0 {
		return nil
	}
	ids := make([]string, len(tasks))
	for i := range tasks {
		ids[i] = tasks[i].ID
	}
	unread, err := a.store.UnreadCommentTaskIDs(ctx, userID, ids)
	if err != nil {
		return err
	}
	applyTaskUnreadFlags(tasks, unread)
	return nil
}

func applyTaskUnreadFlags(tasks []model.Task, unread map[string]bool) {
	for i := range tasks {
		tasks[i].HasUnreadComments = unread[tasks[i].ID]
	}
}

const maxDescriptionLength = 50_000

type createTaskRequest struct {
	BoardID        string  `json:"boardId"`
	Title          string  `json:"title"`
	Subtitle       string  `json:"subtitle"`
	Description    string  `json:"description"`
	Status         string  `json:"status"`
	Priority       string  `json:"priority"`
	TaskType       string  `json:"taskType"`
	DueAt          *string `json:"dueAt"`
	NotifyEmail    *string `json:"notifyEmail"`
	PullRequestURL *string `json:"pullRequestUrl"`
}

func (a *API) createTask(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	var request createTaskRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	request.BoardID = strings.TrimSpace(request.BoardID)
	if request.BoardID == "" {
		writeError(w, http.StatusBadRequest, "boardId is required")
		return
	}
	if !a.authorizeBoardAction(r.Context(), w, user, request.BoardID, permissions.ActionTaskCreate, permissions.Resource{}) {
		return
	}
	request.Title = strings.TrimSpace(request.Title)
	if request.Title == "" || len(request.Title) > 200 {
		writeError(w, http.StatusBadRequest, "title is required and must be 200 characters or fewer")
		return
	}
	if len(request.Subtitle) > 200 {
		writeError(w, http.StatusBadRequest, "subtitle is too long")
		return
	}
	if len(request.Description) > maxDescriptionLength {
		writeError(w, http.StatusBadRequest, "description is too long")
		return
	}
	if request.Status == "" {
		request.Status = "todo"
	}
	if request.Priority == "" {
		request.Priority = "medium"
	}
	if !validStatus(request.Status) || !validPriority(request.Priority) {
		writeError(w, http.StatusBadRequest, "invalid status or priority")
		return
	}
	dueAt, err := parseDueAt(request.DueAt, a.config.Location())
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	notifyEmail, err := parseEmail(request.NotifyEmail)
	if err != nil {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	taskType := strings.TrimSpace(request.TaskType)
	if taskType == "" {
		taskType = model.TaskTypeGeneric
	}
	if !validTaskType(taskType) {
		writeError(w, http.StatusBadRequest, "taskType must be generic or developer")
		return
	}
	var pullRequestURL *string
	if taskType == model.TaskTypeDeveloper {
		pullRequestURL, err = parsePullRequestURL(request.PullRequestURL)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
	} else if request.PullRequestURL != nil && strings.TrimSpace(*request.PullRequestURL) != "" {
		writeError(w, http.StatusBadRequest, "pullRequestUrl is only available for developer tasks")
		return
	}

	task, err := a.store.CreateTask(r.Context(), model.Task{
		BoardID:        request.BoardID,
		Title:          request.Title,
		Subtitle:       strings.TrimSpace(request.Subtitle),
		Description:    strings.TrimSpace(request.Description),
		Status:         request.Status,
		Priority:       request.Priority,
		TaskType:       taskType,
		PullRequestURL: pullRequestURL,
		DueAt:          dueAt,
		NotifyEmail:    notifyEmail,
		CreatedBy:      user.ID,
		CreatedByEmail: user.Email,
	})
	if err != nil {
		a.logger.Error("create task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not create task")
		return
	}
	task.HasUnreadComments = false
	writeJSON(w, http.StatusCreated, map[string]any{"task": task})
}

type nullableString struct {
	Set   bool
	Value *string
}

func (n *nullableString) UnmarshalJSON(data []byte) error {
	n.Set = true
	if string(data) == "null" {
		n.Value = nil
		return nil
	}
	var value string
	if err := json.Unmarshal(data, &value); err != nil {
		return err
	}
	n.Value = &value
	return nil
}

type patchTaskRequest struct {
	BoardID        *string        `json:"boardId"`
	Title          *string        `json:"title"`
	Subtitle       *string        `json:"subtitle"`
	Description    *string        `json:"description"`
	Status         *string        `json:"status"`
	Priority       *string        `json:"priority"`
	TaskType       *string        `json:"taskType"`
	DueAt          nullableString `json:"dueAt"`
	NotifyEmail    nullableString `json:"notifyEmail"`
	PullRequestURL nullableString `json:"pullRequestUrl"`
}

func (a *API) patchTask(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing task id")
		return
	}
	var request patchTaskRequest
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	if request.Description != nil && len(*request.Description) > maxDescriptionLength {
		writeError(w, http.StatusBadRequest, "description is too long")
		return
	}
	// Status and board changes are move semantics; every other field is a
	// plain task update. Both actions go through task access so the assignee
	// rule is applied to the current task, not the board.
	updateFields := make([]string, 0, 5)
	if request.Description != nil {
		updateFields = append(updateFields, "description")
	}
	if request.Priority != nil {
		updateFields = append(updateFields, "priority")
	}
	if request.DueAt.Set {
		updateFields = append(updateFields, "dueAt")
	}
	if request.Title != nil {
		updateFields = append(updateFields, "title")
	}
	if request.Subtitle != nil {
		updateFields = append(updateFields, "subtitle")
	}
	if request.NotifyEmail.Set {
		updateFields = append(updateFields, "notifyEmail")
	}
	if request.TaskType != nil {
		updateFields = append(updateFields, "taskType")
	}
	if request.PullRequestURL.Set {
		updateFields = append(updateFields, "pullRequestUrl")
	}

	destination := ""
	if request.BoardID != nil {
		destination = strings.TrimSpace(*request.BoardID)
		if destination == "" {
			writeError(w, http.StatusBadRequest, "boardId cannot be empty")
			return
		}
	}
	moveRequested := request.Status != nil || request.BoardID != nil

	var taskContext store.TaskAccessContext
	if len(updateFields) > 0 || !moveRequested {
		var ok bool
		taskContext, ok = a.authorizeTaskAction(r.Context(), w, user, id, permissions.ActionTaskUpdate, permissions.Resource{
			ChangedFields: updateFields,
		})
		if !ok {
			return
		}
	}
	if moveRequested {
		if taskContext.BoardID == "" {
			var ok bool
			taskContext, ok = a.authorizeTaskAction(r.Context(), w, user, id, permissions.ActionTaskMove, permissions.Resource{})
			if !ok {
				return
			}
		}
		boardChanged := request.BoardID != nil && destination != taskContext.BoardID
		if _, ok := a.authorizeTaskAction(r.Context(), w, user, id, permissions.ActionTaskMove, permissions.Resource{
			BoardChanged: boardChanged,
		}); !ok {
			return
		}
		if boardChanged {
			// ADMIN and PROJECT_MANAGER cross-board moves also need access to
			// the destination board.
			if !a.authorizeBoardAction(r.Context(), w, user, destination, permissions.ActionTaskMove, permissions.Resource{
				BoardChanged: true,
			}) {
				return
			}
		}
	}

	patch := store.TaskPatch{
		BoardID: request.BoardID, Title: request.Title, Subtitle: request.Subtitle,
		Description: request.Description, Status: request.Status, Priority: request.Priority,
	}
	if patch.Subtitle != nil {
		trimmed := strings.TrimSpace(*patch.Subtitle)
		if len(trimmed) > 200 {
			writeError(w, http.StatusBadRequest, "subtitle is too long")
			return
		}
		patch.Subtitle = &trimmed
	}
	if patch.Title != nil {
		trimmed := strings.TrimSpace(*patch.Title)
		if trimmed == "" || len(trimmed) > 200 {
			writeError(w, http.StatusBadRequest, "title is required and must be 200 characters or fewer")
			return
		}
		patch.Title = &trimmed
	}
	if patch.Status != nil && !validStatus(*patch.Status) {
		writeError(w, http.StatusBadRequest, "invalid status")
		return
	}
	if patch.Priority != nil && !validPriority(*patch.Priority) {
		writeError(w, http.StatusBadRequest, "invalid priority")
		return
	}
	if request.DueAt.Set {
		if request.DueAt.Value == nil || strings.TrimSpace(*request.DueAt.Value) == "" {
			patch.ClearDue = true
		} else {
			value, err := parseDueAt(request.DueAt.Value, a.config.Location())
			if err != nil {
				writeError(w, http.StatusBadRequest, err.Error())
				return
			}
			patch.DueAt = value
		}
	}
	if request.BoardID != nil {
		patch.BoardID = &destination
	}
	if request.NotifyEmail.Set {
		if request.NotifyEmail.Value == nil || strings.TrimSpace(*request.NotifyEmail.Value) == "" {
			patch.ClearNotify = true
		} else {
			value := strings.TrimSpace(*request.NotifyEmail.Value)
			if _, err := mail.ParseAddress(value); err != nil {
				writeError(w, http.StatusBadRequest, "notifyEmail must be a valid email address")
				return
			}
			patch.NotifyEmail = &value
		}
	}
	resultingType := taskContext.TaskType
	if request.TaskType != nil {
		taskType := strings.TrimSpace(*request.TaskType)
		if !validTaskType(taskType) {
			writeError(w, http.StatusBadRequest, "taskType must be generic or developer")
			return
		}
		resultingType = taskType
		patch.TaskType = &taskType
	}
	if request.PullRequestURL.Set {
		if resultingType != model.TaskTypeDeveloper {
			writeError(w, http.StatusBadRequest, "pullRequestUrl is only available for developer tasks")
			return
		}
		value, err := parsePullRequestURL(request.PullRequestURL.Value)
		if err != nil {
			writeError(w, http.StatusBadRequest, err.Error())
			return
		}
		if value == nil {
			patch.ClearPullRequest = true
		} else {
			patch.PullRequestURL = value
		}
	}

	var oldDescription string
	if request.Description != nil {
		var descriptionErr error
		oldDescription, descriptionErr = a.store.TaskDescription(r.Context(), id)
		if descriptionErr != nil {
			a.logger.Error("load task description", "error", descriptionErr, "taskId", id)
			writeError(w, http.StatusInternalServerError, "could not update task")
			return
		}
	}

	task, err := a.store.UpdateTask(r.Context(), id, user.ID, user.Email, patch)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}
	if errors.Is(err, store.ErrInvalidDueDate) {
		writeError(w, http.StatusBadRequest, err.Error())
		return
	}
	if errors.Is(err, store.ErrIncompleteDeveloperTask) {
		writeError(w, http.StatusConflict, err.Error())
		return
	}
	if err != nil {
		a.logger.Error("update task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not update task")
		return
	}
	if request.Description != nil {
		a.deleteRemovedDescriptionImages(r.Context(), bearerToken(r), taskContext.BoardID, id, oldDescription, *request.Description)
	}
	if request.TaskType != nil && task.TaskType != taskContext.TaskType {
		_ = a.store.AddAudit(r.Context(), user.ID, "task.type_changed", "task", id,
			map[string]any{"taskType": taskContext.TaskType},
			map[string]any{"taskType": task.TaskType})
	}
	if !sameOptionalString(taskContext.PullRequestURL, task.PullRequestURL) {
		_ = a.store.AddAudit(r.Context(), user.ID, "task.pull_request_url_changed", "task", id,
			map[string]any{"pullRequestUrl": optionalStringValue(taskContext.PullRequestURL)},
			map[string]any{"pullRequestUrl": optionalStringValue(task.PullRequestURL)})
	}
	// Comments cannot change during a task PATCH, so a failed decoration is
	// logged and left false rather than turning a committed update into a 500.
	tasks := []model.Task{task}
	if err := a.decorateTaskUnread(r.Context(), user.ID, tasks); err != nil {
		a.logger.Warn("decorate task unread after update", "error", err, "taskId", id)
		tasks[0].HasUnreadComments = false
	}
	writeJSON(w, http.StatusOK, map[string]any{"task": tasks[0]})
}

func (a *API) deleteTask(w http.ResponseWriter, r *http.Request) {
	user, _ := r.Context().Value(userKey).(auth.User)
	id := r.PathValue("id")
	if id == "" {
		writeError(w, http.StatusBadRequest, "missing task id")
		return
	}
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, id, permissions.ActionTaskDelete, permissions.Resource{})
	if !ok {
		return
	}
	description, err := a.store.TaskDescription(r.Context(), id)
	if err != nil && !errors.Is(err, store.ErrNotFound) {
		a.logger.Error("load task description", "error", err, "taskId", id)
		writeError(w, http.StatusInternalServerError, "could not delete task")
		return
	}
	err = a.store.DeleteTask(r.Context(), id, user.ID)
	if errors.Is(err, store.ErrNotFound) {
		writeError(w, http.StatusNotFound, "task not found")
		return
	}
	if err != nil {
		a.logger.Error("delete task", "error", err)
		writeError(w, http.StatusInternalServerError, "could not delete task")
		return
	}
	_ = a.store.AddAudit(r.Context(), user.ID, "task.delete", "task", id, nil, nil)
	a.deleteDescriptionImages(r.Context(), bearerToken(r), taskContext.BoardID, id, description)
	w.WriteHeader(http.StatusNoContent)
}

func parseDueAt(value *string, loc *time.Location) (*string, error) {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil, nil
	}
	if loc == nil {
		loc = time.UTC
	}
	trimmed := strings.TrimSpace(*value)
	if parsed, err := time.Parse("2006-01-02", trimmed); err == nil {
		date := parsed.Format("2006-01-02")
		return &date, nil
	}
	if parsed, err := time.Parse(time.RFC3339, trimmed); err == nil {
		// Match the migration: legacy timestamps become the local calendar
		// date in APP_TIMEZONE, not the UTC date.
		date := parsed.In(loc).Format("2006-01-02")
		return &date, nil
	}
	return nil, errors.New("dueAt must be a YYYY-MM-DD date")
}

func parseEmail(value *string) (*string, error) {
	if value == nil || strings.TrimSpace(*value) == "" {
		return nil, nil
	}
	trimmed := strings.TrimSpace(*value)
	if _, err := mail.ParseAddress(trimmed); err != nil {
		return nil, errors.New("notifyEmail must be a valid email address")
	}
	return &trimmed, nil
}

func validStatus(value string) bool {
	return value == "backlog" || value == "todo" || value == "in_progress" || value == "in_review" || value == "done"
}

func validPriority(value string) bool {
	return value == "low" || value == "medium" || value == "high" || value == "urgent"
}

func decodeJSON(r *http.Request, destination any) error {
	decoder := json.NewDecoder(io.LimitReader(r.Body, 1<<20))
	return decoder.Decode(destination)
}

// decodeOptionalJSON decodes the body like decodeJSON but treats an empty body
// as an empty object, for endpoints whose request body is optional.
func decodeOptionalJSON(r *http.Request, destination any) error {
	if r.Body == nil {
		return nil
	}
	err := json.NewDecoder(io.LimitReader(r.Body, 1<<20)).Decode(destination)
	if errors.Is(err, io.EOF) {
		return nil
	}
	return err
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

func writeError(w http.ResponseWriter, status int, message string) {
	code := "INTERNAL"
	switch status {
	case http.StatusUnauthorized:
		code = "UNAUTHORIZED"
	case http.StatusForbidden:
		code = "FORBIDDEN"
	case http.StatusNotFound:
		code = "NOT_FOUND"
	case http.StatusBadRequest:
		code = "VALIDATION"
	case http.StatusConflict:
		code = "CONFLICT"
	}
	writeJSON(w, status, map[string]string{"error": message, "code": code, "message": message})
}
