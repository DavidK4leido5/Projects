package api

import (
	"context"
	"net/http"
	"net/url"
	"path"
	"regexp"

	"github.com/davidk4leido5/taskflow-api/internal/permissions"
	"strings"
)

const descriptionImageBucket = "taskflow-attachments"
const descriptionImagePrefix = "taskflow-image:"

var descriptionImagePattern = regexp.MustCompile(`taskflow-image:([^\s)\"']+)`)

func descriptionImagePaths(markdown string) []string {
	matches := descriptionImagePattern.FindAllStringSubmatch(markdown, -1)
	paths := make([]string, 0, len(matches))
	seen := make(map[string]struct{}, len(matches))
	for _, match := range matches {
		decoded, err := url.PathUnescape(match[1])
		if err != nil {
			continue
		}
		if _, ok := seen[decoded]; ok {
			continue
		}
		seen[decoded] = struct{}{}
		paths = append(paths, decoded)
	}
	return paths
}

func taskDescriptionImagePath(storagePath, boardID, taskID string) string {
	clean := path.Clean(strings.ReplaceAll(strings.TrimSpace(storagePath), "\\", "/"))
	prefix := "boards/" + boardID + "/tasks/" + taskID + "/"
	if clean != strings.ReplaceAll(strings.TrimSpace(storagePath), "\\", "/") {
		return ""
	}
	if !strings.HasPrefix(clean, prefix) {
		return ""
	}
	return clean
}

func validDescriptionImagePaths(markdown, boardID, taskID string) []string {
	paths := make([]string, 0)
	seen := make(map[string]struct{})
	for _, item := range descriptionImagePaths(markdown) {
		valid := taskDescriptionImagePath(item, boardID, taskID)
		if valid == "" {
			continue
		}
		if _, ok := seen[valid]; ok {
			continue
		}
		seen[valid] = struct{}{}
		paths = append(paths, valid)
	}
	return paths
}

func removedDescriptionImages(oldMarkdown, newMarkdown, boardID, taskID string) []string {
	current := make(map[string]struct{})
	for _, item := range descriptionImagePaths(newMarkdown) {
		current[item] = struct{}{}
	}
	removed := make([]string, 0)
	seen := make(map[string]struct{})
	for _, item := range descriptionImagePaths(oldMarkdown) {
		if _, stillUsed := current[item]; stillUsed {
			continue
		}
		if _, alreadyRemoved := seen[item]; alreadyRemoved {
			continue
		}
		valid := taskDescriptionImagePath(item, boardID, taskID)
		if valid == "" {
			continue
		}
		seen[item] = struct{}{}
		removed = append(removed, valid)
	}
	return removed
}

func bearerToken(r *http.Request) string {
	header := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(header, "Bearer ") {
		return ""
	}
	return strings.TrimSpace(strings.TrimPrefix(header, "Bearer "))
}

func (a *API) deleteDescriptionImages(ctx context.Context, accessToken, boardID, taskID string, markdown string) {
	paths := validDescriptionImagePaths(markdown, boardID, taskID)
	if len(paths) == 0 {
		return
	}
	if !a.storage.Enabled(accessToken) {
		a.logger.Warn("description image cleanup skipped: storage credentials not configured", "taskId", taskID)
		return
	}
	if err := a.storage.DeleteObjects(ctx, descriptionImageBucket, paths, accessToken); err != nil {
		a.logger.Error("delete description images", "taskId", taskID, "error", err)
		return
	}
	_ = a.store.DeleteDescriptionImageRows(ctx, taskID, paths)
}

func (a *API) deleteRemovedDescriptionImages(ctx context.Context, accessToken, boardID, taskID, oldMarkdown, newMarkdown string) {
	removed := removedDescriptionImages(oldMarkdown, newMarkdown, boardID, taskID)
	if len(removed) > 0 && a.storage.Enabled(accessToken) {
		if err := a.storage.DeleteObjects(ctx, descriptionImageBucket, removed, accessToken); err != nil {
			a.logger.Error("delete removed description images", "taskId", taskID, "error", err)
		} else {
			_ = a.store.DeleteDescriptionImageRows(ctx, taskID, removed)
		}
	}
	if paths := validDescriptionImagePaths(newMarkdown, boardID, taskID); len(paths) > 0 {
		if err := a.store.SetDescriptionImageReferences(ctx, taskID, boardID, paths); err != nil {
			a.logger.Error("track description image references", "taskId", taskID, "error", err)
		}
	}
}

func (a *API) registerDescriptionImage(w http.ResponseWriter, r *http.Request) {
	user := currentUser(r)
	taskID := r.PathValue("id")
	if taskID == "" {
		writeError(w, http.StatusBadRequest, "missing task id")
		return
	}
	var request map[string]string
	if err := decodeJSON(r, &request); err != nil {
		writeError(w, http.StatusBadRequest, "invalid request body")
		return
	}
	storagePath := strings.TrimSpace(request["storagePath"])
	if storagePath == "" {
		writeError(w, http.StatusBadRequest, "storagePath is required")
		return
	}
	taskContext, ok := a.authorizeTaskAction(r.Context(), w, user, taskID, permissions.ActionTaskUpdate, permissions.Resource{
		ChangedFields: []string{"description"},
	})
	if !ok {
		return
	}
	valid := taskDescriptionImagePath(storagePath, taskContext.BoardID, taskID)
	if valid == "" {
		writeError(w, http.StatusBadRequest, "invalid description image path")
		return
	}
	if err := a.store.RegisterDescriptionImage(r.Context(), taskID, taskContext.BoardID, valid); err != nil {
		a.logger.Error("register description image", "error", err, "taskId", taskID)
		writeError(w, http.StatusInternalServerError, "could not register the image")
		return
	}
	w.WriteHeader(http.StatusNoContent)
}
