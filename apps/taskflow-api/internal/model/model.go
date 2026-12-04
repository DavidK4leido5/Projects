package model

import "time"

type Task struct {
	ID             string          `json:"id"`
	BoardID        string          `json:"boardId"`
	Title          string          `json:"title"`
	Subtitle       string          `json:"subtitle"`
	Description    string          `json:"description"`
	Status         string          `json:"status"`
	Priority       string          `json:"priority"`
	DueAt          *time.Time      `json:"dueAt"`
	NotifyEmail    *string         `json:"notifyEmail"`
	CreatedBy      string          `json:"createdBy"`
	CreatedByEmail string          `json:"createdByEmail"`
	CreatedAt      time.Time       `json:"createdAt"`
	UpdatedAt      time.Time       `json:"updatedAt"`
	CompletedAt    *time.Time      `json:"completedAt"`
	Checklist      []ChecklistItem `json:"checklist"`
	Labels         []Label         `json:"labels"`
	Assignees      []Assignee      `json:"assignees"`
	CommentsCount  int             `json:"commentsCount"`
}

type Board struct {
	ID          string    `json:"id"`
	Name        string    `json:"name"`
	Description string    `json:"description"`
	Kind        string    `json:"kind"`
	Tint        string    `json:"tint"`
	Icon        string    `json:"icon"`
	Pinned      bool      `json:"pinned"`
	Archived    bool      `json:"archived"`
	CreatedBy   string    `json:"createdBy"`
	CreatedAt   time.Time `json:"createdAt"`
	UpdatedAt   time.Time `json:"updatedAt"`
}

type ChecklistItem struct {
	ID        string `json:"id"`
	TaskID    string `json:"taskId"`
	Label     string `json:"label"`
	Completed bool   `json:"completed"`
	Position  int    `json:"position"`
}

type Label struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Tone string `json:"tone"`
}

type Assignee struct {
	UserID string `json:"userId"`
	Email  string `json:"email"`
}

type Comment struct {
	ID          string    `json:"id"`
	TaskID      string    `json:"taskId"`
	AuthorID    string    `json:"authorId"`
	AuthorEmail string    `json:"authorEmail"`
	Body        string    `json:"body"`
	CreatedAt   time.Time `json:"createdAt"`
}

type Event struct {
	ID         string    `json:"id"`
	Type       string    `json:"type"`
	OccurredAt time.Time `json:"occurredAt"`
	ActorID    string    `json:"actorId"`
	Task       Task      `json:"task"`
}

type Notification struct {
	ID        string     `json:"id"`
	UserID    string     `json:"userId"`
	TaskID    *string    `json:"taskId"`
	EventID   string     `json:"eventId"`
	Kind      string     `json:"kind"`
	Title     string     `json:"title"`
	Body      string     `json:"body"`
	ReadAt    *time.Time `json:"readAt"`
	CreatedAt time.Time  `json:"createdAt"`
}

func (t Task) IsTerminal() bool { return t.Status == "done" }
