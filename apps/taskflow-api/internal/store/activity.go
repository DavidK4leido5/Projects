package store

import (
	"context"
	"encoding/json"
	"fmt"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
)

type activityLine struct {
	Type    string
	Text    string
	Payload map[string]any
}

func statusTitle(status string) string {
	switch status {
	case "backlog":
		return "Backlog"
	case "todo":
		return "To Do"
	case "in_progress":
		return "In Progress"
	case "in_review":
		return "In Review"
	case "done":
		return "Done"
	default:
		return status
	}
}

func priorityTitle(priority string) string {
	switch priority {
	case "low":
		return "Low"
	case "medium":
		return "Medium"
	case "high":
		return "High"
	case "urgent":
		return "Urgent"
	default:
		return priority
	}
}

func (s *Store) addActivity(
	ctx context.Context,
	tx pgx.Tx,
	taskID, actorID, actorEmail, activityType, text string,
	payload map[string]any,
) error {
	raw := []byte("{}")
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return err
		}
		raw = encoded
	}
	_, err := tx.Exec(ctx, `
		insert into taskflow.task_activity (task_id, actor_id, actor_email, type, text, payload)
		values ($1, $2, $3, $4, $5, $6::jsonb)
	`, taskID, actorID, actorEmail, activityType, text, string(raw))
	return err
}

func sameTime(a, b *time.Time) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	return a.Equal(*b)
}

func formatDue(at *time.Time) string {
	if at == nil {
		return ""
	}
	return at.UTC().Format("Jan 2, 2006")
}

type taskSnapshot struct {
	BoardID     string
	Title       string
	Description string
	Status      string
	Priority    string
	DueAt       *time.Time
}

func diffTaskActivity(before, after taskSnapshot) []activityLine {
	lines := make([]activityLine, 0, 4)

	if before.Status != after.Status {
		lines = append(lines, activityLine{
			Type:    "task.status_changed",
			Text:    fmt.Sprintf("moved this task from %s to %s", statusTitle(before.Status), statusTitle(after.Status)),
			Payload: map[string]any{"from": before.Status, "to": after.Status},
		})
	}
	if before.Priority != after.Priority {
		lines = append(lines, activityLine{
			Type:    "task.priority_changed",
			Text:    fmt.Sprintf("changed priority from %s to %s", priorityTitle(before.Priority), priorityTitle(after.Priority)),
			Payload: map[string]any{"from": before.Priority, "to": after.Priority},
		})
	}
	if before.Title != after.Title {
		lines = append(lines, activityLine{
			Type:    "task.title_changed",
			Text:    "changed the title",
			Payload: map[string]any{"from": before.Title, "to": after.Title},
		})
	}
	if !sameTime(before.DueAt, after.DueAt) {
		text := "removed the due date"
		payload := map[string]any{"from": formatDue(before.DueAt), "to": ""}
		if after.DueAt != nil {
			text = "set the due date to " + formatDue(after.DueAt)
			payload["to"] = formatDue(after.DueAt)
		}
		lines = append(lines, activityLine{Type: "task.due_changed", Text: text, Payload: payload})
	}
	if before.Description != after.Description {
		lines = append(lines, activityLine{
			Type:    "task.description_changed",
			Text:    "updated the description",
			Payload: map[string]any{},
		})
	}
	if before.BoardID != after.BoardID {
		lines = append(lines, activityLine{
			Type:    "task.board_changed",
			Text:    "moved this task to another board",
			Payload: map[string]any{"from": before.BoardID, "to": after.BoardID},
		})
	}
	return lines
}

func checklistItemSnippet(label string) string {
	label = strings.TrimSpace(label)
	if len(label) > 80 {
		label = label[:77] + "..."
	}
	return label
}
