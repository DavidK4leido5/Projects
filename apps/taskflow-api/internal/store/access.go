package store

import (
	"context"
	"errors"
	"strings"

	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/model"
)

var (
	ErrForbidden            = errors.New("forbidden")
	ErrLastAdmin            = errors.New("at least one admin is required")
	ErrInvalidBoardRole     = errors.New("invalid board role")
	ErrInvalidWorkspaceRole = errors.New("invalid workspace role")
)

// BoardAccess returns the effective role for a user on a board. Global
// workspace admins always get admin and can access boards they are not a
// member of. Unknown boards return ErrNotFound.
func (s *Store) BoardAccess(ctx context.Context, userID, boardID string) (string, error) {
	var role string
	err := s.pool.QueryRow(ctx, `
		select case
			when wm.role = 'admin' then 'admin'
			else coalesce(bm.role, '')
		end
		from taskflow.boards b
		left join taskflow.board_members bm
			on bm.board_id = b.id and bm.user_id = $2
		left join taskflow.workspace_members wm
			on wm.user_id = $2
		where b.id = $1
	`, boardID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", err
	}
	if role == "" {
		return "", ErrForbidden
	}
	return role, nil
}

func (s *Store) TaskBoardID(ctx context.Context, taskID string) (string, error) {
	var boardID string
	err := s.pool.QueryRow(ctx, `
		select board_id::text from taskflow.tasks
		where id = $1 and deleted_at is null
	`, taskID).Scan(&boardID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return boardID, err
}

func (s *Store) ChecklistTaskID(ctx context.Context, id string) (string, error) {
	var taskID string
	err := s.pool.QueryRow(ctx, `
		select task_id::text from taskflow.checklist_items where id = $1
	`, id).Scan(&taskID)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", ErrNotFound
	}
	return taskID, err
}

type CommentContext struct {
	TaskID   string
	BoardID  string
	AuthorID string
}

func (s *Store) CommentContext(ctx context.Context, commentID string) (CommentContext, error) {
	var result CommentContext
	err := s.pool.QueryRow(ctx, `
		select c.task_id::text, t.board_id::text, c.author_id::text
		from taskflow.comments c
		join taskflow.tasks t on t.id = c.task_id
		where c.id = $1 and t.deleted_at is null
	`, commentID).Scan(&result.TaskID, &result.BoardID, &result.AuthorID)
	if errors.Is(err, pgx.ErrNoRows) {
		return CommentContext{}, ErrNotFound
	}
	return result, err
}

type AttachmentContext struct {
	TaskID     string
	BoardID    string
	UploadedBy string
}

func (s *Store) AttachmentContext(ctx context.Context, attachmentID string) (AttachmentContext, error) {
	var result AttachmentContext
	err := s.pool.QueryRow(ctx, `
		select a.task_id::text, a.board_id::text, a.uploaded_by::text
		from taskflow.attachments a
		where a.id = $1 and a.deleted_at is null
	`, attachmentID).Scan(&result.TaskID, &result.BoardID, &result.UploadedBy)
	if errors.Is(err, pgx.ErrNoRows) {
		return AttachmentContext{}, ErrNotFound
	}
	return result, err
}

func RoleAllows(role, minimum string) bool {
	if minimum == "viewer" {
		return role != ""
	}
	if role == "admin" {
		return true
	}
	return role == "member" && minimum == "member"
}

func workspaceName(email string) string {
	local := strings.SplitN(email, "@", 2)[0]
	if local == "" {
		return "Member"
	}
	parts := strings.FieldsFunc(local, func(r rune) bool { return r == '.' || r == '_' || r == '-' })
	for i, part := range parts {
		if part == "" {
			continue
		}
		parts[i] = strings.ToUpper(part[:1]) + part[1:]
	}
	return strings.Join(parts, " ")
}

func (s *Store) WorkspaceRole(ctx context.Context, userID string) (string, error) {
	var role string
	err := s.pool.QueryRow(ctx, `
		select role from taskflow.workspace_members where user_id = $1
	`, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return "member", nil
	}
	return role, err
}

func (s *Store) ProfileForUser(ctx context.Context, userID, fallbackEmail string) (model.Profile, error) {
	var profile model.Profile
	err := s.pool.QueryRow(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			coalesce(wm.role, 'member')
		from taskflow.profiles p
		left join taskflow.workspace_members wm on wm.user_id = p.user_id
		where p.user_id = $1
	`, userID).Scan(&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL, &profile.Role)
	if errors.Is(err, pgx.ErrNoRows) {
		profile = model.Profile{ID: userID, Email: fallbackEmail, Name: workspaceName(fallbackEmail), Role: "member"}
		return profile, nil
	}
	if err != nil {
		return model.Profile{}, err
	}
	if profile.Name == "" {
		profile.Name = workspaceName(profile.Email)
	}
	return profile, nil
}

func (s *Store) WorkspaceMembers(ctx context.Context) ([]model.Profile, error) {
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url, wm.role
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		order by p.name, p.email
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	members := make([]model.Profile, 0)
	for rows.Next() {
		var member model.Profile
		if err := rows.Scan(&member.ID, &member.Email, &member.Name, &member.AvatarURL, &member.Role); err != nil {
			return nil, err
		}
		if member.Name == "" {
			member.Name = workspaceName(member.Email)
		}
		members = append(members, member)
	}
	return members, rows.Err()
}

func (s *Store) UpdateWorkspaceMemberRole(ctx context.Context, userID, role string) (model.Profile, error) {
	if role != "admin" && role != "member" {
		return model.Profile{}, ErrInvalidWorkspaceRole
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Profile{}, err
	}
	defer tx.Rollback(ctx)

	var current string
	err = tx.QueryRow(ctx, `
		select role from taskflow.workspace_members where user_id = $1 for update
	`, userID).Scan(&current)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Profile{}, ErrNotFound
	}
	if err != nil {
		return model.Profile{}, err
	}
	if current == "admin" && role != "admin" {
		var admins int
		if err := tx.QueryRow(ctx, `
			select count(*)::int from taskflow.workspace_members
			where role = 'admin' and user_id <> $1
		`, userID).Scan(&admins); err != nil {
			return model.Profile{}, err
		}
		if admins == 0 {
			return model.Profile{}, ErrLastAdmin
		}
	}
	if _, err := tx.Exec(ctx, `
		update taskflow.workspace_members set role = $2 where user_id = $1
	`, userID, role); err != nil {
		return model.Profile{}, err
	}
	var profile model.Profile
	err = tx.QueryRow(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url, wm.role
		from taskflow.profiles p
		join taskflow.workspace_members wm on wm.user_id = p.user_id
		where p.user_id = $1
	`, userID).Scan(&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL, &profile.Role)
	if err != nil {
		return model.Profile{}, err
	}
	if profile.Name == "" {
		profile.Name = workspaceName(profile.Email)
	}
	return profile, tx.Commit(ctx)
}

func (s *Store) BoardMemberCount(ctx context.Context, boardID string) (int, error) {
	var count int
	err := s.pool.QueryRow(ctx, `
		select count(*)::int from taskflow.board_members where board_id = $1
	`, boardID).Scan(&count)
	return count, err
}

func (s *Store) BoardMembers(ctx context.Context, boardID string) ([]model.BoardMember, error) {
	rows, err := s.pool.Query(ctx, `
		select bm.user_id::text, p.email, p.name, p.avatar_url, bm.role
		from taskflow.board_members bm
		join taskflow.profiles p on p.user_id = bm.user_id
		where bm.board_id = $1
		order by p.name, p.email
	`, boardID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	members := make([]model.BoardMember, 0)
	for rows.Next() {
		var member model.BoardMember
		if err := rows.Scan(&member.UserID, &member.Email, &member.Name, &member.AvatarURL, &member.Role); err != nil {
			return nil, err
		}
		if member.Name == "" {
			member.Name = workspaceName(member.Email)
		}
		members = append(members, member)
	}
	return members, rows.Err()
}

func validBoardRole(role string) bool {
	return role == "admin" || role == "member" || role == "viewer"
}

func (s *Store) UpsertBoardMember(ctx context.Context, boardID, userID, role string) (model.BoardMember, error) {
	if !validBoardRole(role) {
		return model.BoardMember{}, ErrInvalidBoardRole
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.BoardMember{}, err
	}
	defer tx.Rollback(ctx)

	var currentRole string
	err = tx.QueryRow(ctx, `
		select role from taskflow.board_members
		where board_id = $1 and user_id = $2
		for update
	`, boardID, userID).Scan(&currentRole)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return model.BoardMember{}, err
	}
	if currentRole == "admin" && role != "admin" {
		var admins int
		if err := tx.QueryRow(ctx, `
			select count(*)::int from taskflow.board_members
			where board_id = $1 and role = 'admin' and user_id <> $2
		`, boardID, userID).Scan(&admins); err != nil {
			return model.BoardMember{}, err
		}
		if admins == 0 {
			return model.BoardMember{}, ErrLastAdmin
		}
	}

	if _, err := tx.Exec(ctx, `
		insert into taskflow.board_members (board_id, user_id, role)
		values ($1, $2, $3)
		on conflict (board_id, user_id) do update set role = excluded.role
	`, boardID, userID, role); err != nil {
		return model.BoardMember{}, err
	}

	var member model.BoardMember
	err = tx.QueryRow(ctx, `
		select bm.user_id::text, p.email, p.name, p.avatar_url, bm.role
		from taskflow.board_members bm
		join taskflow.profiles p on p.user_id = bm.user_id
		where bm.board_id = $1 and bm.user_id = $2
	`, boardID, userID).Scan(&member.UserID, &member.Email, &member.Name, &member.AvatarURL, &member.Role)
	if err != nil {
		return model.BoardMember{}, err
	}
	if member.Name == "" {
		member.Name = workspaceName(member.Email)
	}
	return member, tx.Commit(ctx)
}

func (s *Store) RemoveBoardMember(ctx context.Context, boardID, userID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	var role string
	err = tx.QueryRow(ctx, `
		select role from taskflow.board_members
		where board_id = $1 and user_id = $2
		for update
	`, boardID, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return ErrNotFound
	}
	if err != nil {
		return err
	}
	if role == "admin" {
		var admins int
		if err := tx.QueryRow(ctx, `
			select count(*)::int from taskflow.board_members
			where board_id = $1 and role = 'admin' and user_id <> $2
		`, boardID, userID).Scan(&admins); err != nil {
			return err
		}
		if admins == 0 {
			return ErrLastAdmin
		}
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.board_members where board_id = $1 and user_id = $2
	`, boardID, userID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) WorkspaceUserExists(ctx context.Context, userID string) (bool, error) {
	var exists bool
	err := s.pool.QueryRow(ctx, `
		select exists(select 1 from taskflow.workspace_members where user_id = $1)
	`, userID).Scan(&exists)
	return exists, err
}

func (s *Store) ListBoardsForUser(ctx context.Context, userID string) ([]model.Board, error) {
	rows, err := s.pool.Query(ctx, `
		select b.id::text, b.name, b.description, b.kind, b.tint, b.icon,
			b.pinned, b.archived, b.created_by::text, b.created_at, b.updated_at,
			case when wm.role = 'admin' then 'admin' else coalesce(bm.role, '') end,
			(select count(*)::int from taskflow.board_members bm2 where bm2.board_id = b.id)
		from taskflow.boards b
		left join taskflow.board_members bm
			on bm.board_id = b.id and bm.user_id = $1
		left join taskflow.workspace_members wm on wm.user_id = $1
		where bm.user_id is not null or wm.role = 'admin'
		order by b.pinned desc, b.updated_at desc
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	boards := make([]model.Board, 0)
	for rows.Next() {
		var board model.Board
		if err := rows.Scan(
			&board.ID, &board.Name, &board.Description, &board.Kind, &board.Tint,
			&board.Icon, &board.Pinned, &board.Archived, &board.CreatedBy,
			&board.CreatedAt, &board.UpdatedAt, &board.Role, &board.MemberCount,
		); err != nil {
			return nil, err
		}
		boards = append(boards, board)
	}
	return boards, rows.Err()
}

func (s *Store) ListTasksForUser(ctx context.Context, userID string) ([]model.Task, error) {
	query := "select " + taskColumns + `
		from taskflow.tasks t
		where t.deleted_at is null
		  and (
			exists (
				select 1 from taskflow.board_members bm
				where bm.board_id = t.board_id and bm.user_id = $1
			)
			or exists (
				select 1 from taskflow.workspace_members wm
				where wm.user_id = $1 and wm.role = 'admin'
			)
		  )
		order by t.created_at desc
	`
	rows, err := s.pool.Query(ctx, query, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	tasks := make([]model.Task, 0)
	for rows.Next() {
		task, err := scanTask(rows)
		if err != nil {
			return nil, err
		}
		tasks = append(tasks, task)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	return s.withTaskRelations(ctx, tasks)
}
