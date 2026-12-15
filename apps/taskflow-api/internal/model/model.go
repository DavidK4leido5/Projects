package model

import "time"

const (
	TaskTypeGeneric   = "generic"
	TaskTypeDeveloper = "developer"
)

type Task struct {
	ID                string          `json:"id"`
	BoardID           string          `json:"boardId"`
	Title             string          `json:"title"`
	Subtitle          string          `json:"subtitle"`
	Description       string          `json:"description"`
	Status            string          `json:"status"`
	Priority          string          `json:"priority"`
	TaskType          string          `json:"taskType"`
	PullRequestURL    *string         `json:"pullRequestUrl"`
	DueAt             *time.Time      `json:"dueAt"`
	NotifyEmail       *string         `json:"notifyEmail"`
	CreatedBy         string          `json:"createdBy"`
	CreatedByEmail    string          `json:"createdByEmail"`
	CreatedAt         time.Time       `json:"createdAt"`
	UpdatedAt         time.Time       `json:"updatedAt"`
	CompletedAt       *time.Time      `json:"completedAt"`
	Checklist         []ChecklistItem `json:"checklist"`
	Labels            []Label         `json:"labels"`
	Assignees         []Assignee      `json:"assignees"`
	CommentsCount     int             `json:"commentsCount"`
	HasUnreadComments bool            `json:"hasUnreadComments"`
	AttachmentsCount  int             `json:"attachmentsCount"`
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
	Role        string    `json:"role,omitempty"`
	MemberCount int       `json:"memberCount"`
}

type ChecklistItem struct {
	ID        string  `json:"id"`
	TaskID    string  `json:"taskId"`
	Label     string  `json:"label"`
	Completed bool    `json:"completed"`
	Position  int     `json:"position"`
	CommitSHA *string `json:"commitSha"`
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

type Profile struct {
	ID        string    `json:"id"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	AvatarURL *string   `json:"avatarUrl"`
	Role      string    `json:"role"`
	IsActive  bool      `json:"isActive"`
	CreatedAt time.Time `json:"createdAt"`
}

type BoardMember struct {
	UserID    string    `json:"userId"`
	Email     string    `json:"email"`
	Name      string    `json:"name"`
	AvatarURL *string   `json:"avatarUrl,omitempty"`
	Role      string    `json:"role"`
	IsActive  bool      `json:"isActive"`
	AddedAt   time.Time `json:"addedAt"`
}

type UserRow struct {
	Profile
	BoardIDs   []string `json:"boardIds"`
	BoardNames []string `json:"boardNames"`
}

type AuditEntry struct {
	ID         string         `json:"id"`
	ActorID    *string        `json:"actorId,omitempty"`
	ActorName  string         `json:"actorName,omitempty"`
	Action     string         `json:"action"`
	TargetType string         `json:"targetType"`
	TargetID   *string        `json:"targetId,omitempty"`
	Before     map[string]any `json:"before"`
	After      map[string]any `json:"after"`
	CreatedAt  time.Time      `json:"createdAt"`
}

type CommentUser struct {
	ID        string  `json:"id"`
	Email     string  `json:"email,omitempty"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl,omitempty"`
}

type Attachment struct {
	ID             string    `json:"id"`
	TaskID         string    `json:"taskId"`
	CommentID      *string   `json:"commentId,omitempty"`
	FileName       string    `json:"fileName"`
	MimeType       string    `json:"mimeType"`
	SizeBytes      int64     `json:"sizeBytes"`
	StoragePath    string    `json:"storagePath"`
	Width          *int      `json:"width,omitempty"`
	Height         *int      `json:"height,omitempty"`
	DurationSec    *float64  `json:"durationSec,omitempty"`
	UploadedBy     string    `json:"uploadedBy"`
	UploadedByName string    `json:"uploadedByName"`
	CreatedAt      time.Time `json:"createdAt"`
}

type TaskComment struct {
	ID              string        `json:"id"`
	TaskID          string        `json:"taskId"`
	Seq             int64         `json:"seq"`
	ParentID        *string       `json:"parentId,omitempty"`
	Kind            string        `json:"kind"`
	Title           string        `json:"title,omitempty"`
	BodyHTML        string        `json:"bodyHtml"`
	PlainText       string        `json:"plainText"`
	AuthorID        string        `json:"authorId"`
	AuthorName      string        `json:"authorName"`
	AuthorEmail     string        `json:"authorEmail"`
	AuthorAvatarURL *string       `json:"authorAvatarUrl,omitempty"`
	Mentions        []CommentUser `json:"mentions"`
	Attachments     []Attachment  `json:"attachments"`
	Assignee        *CommentUser  `json:"assignee,omitempty"`
	Resolved        bool          `json:"resolved"`
	ResolvedByName  *string       `json:"resolvedByName,omitempty"`
	ResolvedAt      *time.Time    `json:"resolvedAt,omitempty"`
	Pinned          bool          `json:"pinned"`
	EditedAt        *time.Time    `json:"editedAt,omitempty"`
	DeletedAt       *time.Time    `json:"deletedAt,omitempty"`
	CreatedAt       time.Time     `json:"createdAt"`
	UpdatedAt       time.Time     `json:"updatedAt"`
	Replies         []TaskComment `json:"replies"`
}

type TaskActivity struct {
	ID         string         `json:"id"`
	TaskID     string         `json:"taskId"`
	ActorID    string         `json:"actorId"`
	ActorName  string         `json:"actorName"`
	ActorEmail string         `json:"actorEmail"`
	Type       string         `json:"type"`
	Text       string         `json:"text"`
	Payload    map[string]any `json:"payload"`
	CreatedAt  time.Time      `json:"createdAt"`
}

type Watcher struct {
	UserID    string  `json:"userId"`
	Email     string  `json:"email"`
	Name      string  `json:"name"`
	AvatarURL *string `json:"avatarUrl,omitempty"`
}

type CommentThread struct {
	Comments    []TaskComment  `json:"comments"`
	Activity    []TaskActivity `json:"activity"`
	Watchers    []Watcher      `json:"watchers"`
	Watching    bool           `json:"watching"`
	LastReadAt  *time.Time     `json:"lastReadAt,omitempty"`
	LastReadSeq int64          `json:"lastReadSeq"`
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
