package store

import (
	"context"
	"errors"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/davidk4leido5/taskflow-api/internal/model"
	"github.com/davidk4leido5/taskflow-api/internal/permissions"
)

var (
	ErrForbidden      = errors.New("forbidden")
	ErrLastAdmin      = errors.New("at least one active admin is required")
	ErrInvalidRole    = errors.New("invalid role")
	ErrDuplicateEmail = errors.New("email already exists")
	ErrInvalidAccount = errors.New("invalid account")
)

type UserAccount struct {
	ID                    string
	Email                 string
	Role                  string
	IsActive              bool
	SessionsInvalidBefore *time.Time
	TokenVersion          int
}

func (s *Store) UserAccount(ctx context.Context, userID string) (UserAccount, error) {
	var account UserAccount
	err := s.pool.QueryRow(ctx, `
		select p.user_id::text, coalesce(p.email, ''), wm.role, wm.is_active,
			wm.sessions_invalid_before, wm.token_version
		from taskflow.workspace_members wm
		left join taskflow.profiles p on p.user_id = wm.user_id
		where wm.user_id = $1
	`, userID).Scan(
		&account.ID, &account.Email, &account.Role, &account.IsActive,
		&account.SessionsInvalidBefore, &account.TokenVersion,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return UserAccount{}, ErrNotFound
	}
	return account, err
}

func (s *Store) EnsureInitialAdmin(ctx context.Context, email string) error {
	email = strings.TrimSpace(strings.ToLower(email))
	if email == "" {
		return nil
	}
	_, err := s.pool.Exec(ctx, `
		update taskflow.workspace_members wm
		set role = 'ADMIN',
			is_active = true,
			token_version = wm.token_version + 1,
			sessions_invalid_before = now() - interval '1 second',
			updated_at = now()
		from auth.users u
		where u.id = wm.user_id and lower(u.email) = $1
		  and (wm.role <> 'ADMIN' or not wm.is_active)
		  and (wm.role <> 'ADMIN' or not wm.is_active)
	`, email)
	return err
}

func (s *Store) WorkspaceRole(ctx context.Context, userID string) (string, error) {
	var role string
	err := s.pool.QueryRow(ctx, `
		select role from taskflow.workspace_members where user_id = $1
	`, userID).Scan(&role)
	if errors.Is(err, pgx.ErrNoRows) {
		return permissions.RoleUser, nil
	}
	return role, err
}

func (s *Store) ProfileForUser(ctx context.Context, userID, fallbackEmail string) (model.Profile, error) {
	var profile model.Profile
	err := s.pool.QueryRow(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.profiles p
		join taskflow.workspace_members wm on wm.user_id = p.user_id
		where p.user_id = $1
	`, userID).Scan(
		&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
		&profile.Role, &profile.IsActive, &profile.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Profile{}, ErrNotFound
	}
	if err != nil {
		return model.Profile{}, err
	}
	if profile.Name == "" {
		profile.Name = workspaceName(profile.Email)
	}
	if profile.Email == "" {
		profile.Email = fallbackEmail
	}
	return profile, nil
}

func (s *Store) WorkspaceMembers(ctx context.Context) ([]model.Profile, error) {
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		order by p.name, p.email
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanProfiles(rows)
}

func (s *Store) ActiveWorkspaceMembers(ctx context.Context) ([]model.Profile, error) {
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.is_active
		order by p.name, p.email
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanProfiles(rows)
}

// ActiveWorkspaceMembersForUser returns the current user plus active members of
// boards they can access. Used for the bootstrap directory so a non-admin never
// receives the full workspace user directory.
func (s *Store) ActiveWorkspaceMembersForUser(ctx context.Context, userID string) ([]model.Profile, error) {
	rows, err := s.pool.Query(ctx, `
		select distinct p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.is_active
		  and (
			wm.user_id = $1
			or exists (
				select 1
				from taskflow.board_members bm
				join taskflow.board_members own on own.board_id = bm.board_id
				where bm.user_id = wm.user_id and own.user_id = $1
			)
		  )
		order by p.name, p.email
	`, userID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	return scanProfiles(rows)
}

func scanProfiles(rows pgx.Rows) ([]model.Profile, error) {
	profiles := make([]model.Profile, 0)
	for rows.Next() {
		var profile model.Profile
		if err := rows.Scan(
			&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
			&profile.Role, &profile.IsActive, &profile.CreatedAt,
		); err != nil {
			return nil, err
		}
		if profile.Name == "" {
			profile.Name = workspaceName(profile.Email)
		}
		profiles = append(profiles, profile)
	}
	return profiles, rows.Err()
}

func (s *Store) BoardExists(ctx context.Context, boardID string) (bool, error) {
	var exists bool
	err := s.pool.QueryRow(ctx, `select exists(select 1 from taskflow.boards where id = $1)`, boardID).Scan(&exists)
	return exists, err
}

func (s *Store) BoardMemberCount(ctx context.Context, boardID string) (int, error) {
	var count int
	err := s.pool.QueryRow(ctx, `
		select count(*)::int from taskflow.board_members where board_id = $1
	`, boardID).Scan(&count)
	return count, err
}

// BoardMembership returns the current global role, whether the user is a
// member of the board, and whether the board exists.
func (s *Store) BoardMembership(ctx context.Context, userID, boardID string) (string, bool, bool, error) {
	var role string
	var isMember bool
	err := s.pool.QueryRow(ctx, `
		select wm.role,
			exists (
				select 1 from taskflow.board_members bm
				where bm.board_id = b.id and bm.user_id = wm.user_id
			)
		from taskflow.boards b
		join taskflow.workspace_members wm on wm.user_id = $2
		where b.id = $1
	`, boardID, userID).Scan(&role, &isMember)
	if errors.Is(err, pgx.ErrNoRows) {
		return "", false, false, ErrNotFound
	}
	return role, isMember, true, err
}

type BoardAccessContext struct {
	Role      string
	Kind      string
	CreatedBy string
	IsMember  bool
}

// BoardAccessContext loads the board visibility fields and the caller's
// membership. Personal boards are owner-only, so callers cannot use a global
// admin bypass for them.
func (s *Store) BoardAccessContext(ctx context.Context, userID, boardID string) (BoardAccessContext, error) {
	var result BoardAccessContext
	err := s.pool.QueryRow(ctx, `
		select wm.role, b.kind, b.created_by::text,
			exists (
				select 1 from taskflow.board_members bm
				where bm.board_id = b.id and bm.user_id = wm.user_id
			)
		from taskflow.boards b
		join taskflow.workspace_members wm on wm.user_id = $2
		where b.id = $1
	`, boardID, userID).Scan(&result.Role, &result.Kind, &result.CreatedBy, &result.IsMember)
	if errors.Is(err, pgx.ErrNoRows) {
		return BoardAccessContext{}, ErrNotFound
	}
	return result, err
}

func (s *Store) ChecklistTaskID(ctx context.Context, id string) (string, error) {
	var taskID string
	err := s.pool.QueryRow(ctx, `select task_id::text from taskflow.checklist_items where id = $1`, id).Scan(&taskID)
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
		where c.id = $1 and t.deleted_at is null and c.deleted_at is null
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

type TaskAccessContext struct {
	BoardID        string
	BoardKind      string
	BoardCreatedBy string
	TaskCreatedBy  string
	AssigneeIDs    []string
	TaskType       string
	PullRequestURL *string
}

func (s *Store) TaskAccessContext(ctx context.Context, taskID string) (TaskAccessContext, error) {
	var result TaskAccessContext
	var assignees []string
	err := s.pool.QueryRow(ctx, `
		select t.board_id::text, b.kind, b.created_by::text, t.created_by::text,
			t.task_type, t.pull_request_url,
			coalesce(array_agg(ta.user_id::text) filter (where ta.user_id is not null), '{}')
		from taskflow.tasks t
		join taskflow.boards b on b.id = t.board_id
		left join taskflow.task_assignees ta on ta.task_id = t.id
		where t.id = $1 and t.deleted_at is null
		group by t.board_id, b.kind, b.created_by, t.created_by, t.task_type, t.pull_request_url
	`, taskID).Scan(&result.BoardID, &result.BoardKind, &result.BoardCreatedBy, &result.TaskCreatedBy, &result.TaskType, &result.PullRequestURL, &assignees)
	if errors.Is(err, pgx.ErrNoRows) {
		return TaskAccessContext{}, ErrNotFound
	}
	result.AssigneeIDs = assignees
	return result, err
}

type BoardMemberAccess struct {
	Role     string
	IsActive bool
}

func (s *Store) BoardMemberAccess(ctx context.Context, boardID, userID string) (BoardMemberAccess, error) {
	var result BoardMemberAccess
	err := s.pool.QueryRow(ctx, `
		select wm.role, wm.is_active
		from taskflow.board_members bm
		join taskflow.workspace_members wm on wm.user_id = bm.user_id
		where bm.board_id = $1 and bm.user_id = $2
	`, boardID, userID).Scan(&result.Role, &result.IsActive)
	if errors.Is(err, pgx.ErrNoRows) {
		return BoardMemberAccess{}, ErrNotFound
	}
	return result, err
}

func (s *Store) BoardMembers(ctx context.Context, boardID string) ([]model.BoardMember, error) {
	rows, err := s.pool.Query(ctx, `
		select bm.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, bm.added_at
		from taskflow.board_members bm
		join taskflow.profiles p on p.user_id = bm.user_id
		join taskflow.workspace_members wm on wm.user_id = bm.user_id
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
		if err := rows.Scan(
			&member.UserID, &member.Email, &member.Name, &member.AvatarURL,
			&member.Role, &member.IsActive, &member.AddedAt,
		); err != nil {
			return nil, err
		}
		if member.Name == "" {
			member.Name = workspaceName(member.Email)
		}
		members = append(members, member)
	}
	return members, rows.Err()
}

func (s *Store) UpsertBoardMember(ctx context.Context, boardID, userID, addedBy string) (model.BoardMember, error) {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.BoardMember{}, err
	}
	defer tx.Rollback(ctx)

	// RETURNING tells a genuinely new membership apart from an existing one so
	// only real adds notify the user.
	var insertedID string
	err = tx.QueryRow(ctx, `
		insert into taskflow.board_members (board_id, user_id, added_by)
		values ($1, $2, nullif($3, '')::uuid)
		on conflict (board_id, user_id) do nothing
		returning user_id::text
	`, boardID, userID, addedBy).Scan(&insertedID)
	if err != nil && !errors.Is(err, pgx.ErrNoRows) {
		return model.BoardMember{}, err
	}
	var member model.BoardMember
	err = tx.QueryRow(ctx, `
		select bm.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, bm.added_at
		from taskflow.board_members bm
		join taskflow.profiles p on p.user_id = bm.user_id
		join taskflow.workspace_members wm on wm.user_id = bm.user_id
		where bm.board_id = $1 and bm.user_id = $2
	`, boardID, userID).Scan(
		&member.UserID, &member.Email, &member.Name, &member.AvatarURL,
		&member.Role, &member.IsActive, &member.AddedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.BoardMember{}, ErrNotFound
	}
	if err != nil {
		return model.BoardMember{}, err
	}
	if member.Name == "" {
		member.Name = workspaceName(member.Email)
	}
	if insertedID != "" {
		if err := s.notifyBoardMemberAdded(ctx, tx, boardID, userID, addedBy); err != nil {
			return model.BoardMember{}, err
		}
	}
	return member, tx.Commit(ctx)
}

func (s *Store) RemoveBoardMember(ctx context.Context, boardID, userID string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	tag, err := tx.Exec(ctx, `
		delete from taskflow.board_members where board_id = $1 and user_id = $2
	`, boardID, userID)
	if err != nil {
		return err
	}
	if tag.RowsAffected() == 0 {
		return ErrNotFound
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.task_assignees ta
		using taskflow.tasks t
		where ta.task_id = t.id and t.board_id = $1 and ta.user_id = $2
	`, boardID, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.task_watchers tw
		using taskflow.tasks t
		where tw.task_id = t.id and t.board_id = $1 and tw.user_id = $2
	`, boardID, userID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) WorkspaceUserExists(ctx context.Context, userID string) (bool, error) {
	var active bool
	err := s.pool.QueryRow(ctx, `
		select is_active from taskflow.workspace_members where user_id = $1
	`, userID).Scan(&active)
	if errors.Is(err, pgx.ErrNoRows) {
		return false, nil
	}
	return active, err
}

func (s *Store) ListBoardsForUser(ctx context.Context, userID string) ([]model.Board, error) {
	rows, err := s.pool.Query(ctx, `
		select b.id::text, b.name, b.description, b.kind, b.tint, b.icon,
			b.pinned, b.archived, b.created_by::text, b.created_at, b.updated_at,
			wm.role,
			(select count(*)::int from taskflow.board_members bm2 where bm2.board_id = b.id)
		from taskflow.boards b
		join taskflow.workspace_members wm on wm.user_id = $1 and wm.is_active
		where (
			(b.kind = 'personal' and b.created_by = $1)
			or (b.kind <> 'personal' and (
				wm.role = 'ADMIN'
				or exists (
					select 1 from taskflow.board_members bm
					where bm.board_id = b.id and bm.user_id = $1
				)
			))
		)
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
	rows, err := s.pool.Query(ctx, `
		select t.id::text, t.board_id::text, t.title, t.subtitle, t.description, t.status, t.priority,
			to_char(t.due_at, 'YYYY-MM-DD') as due_at, t.notify_email, t.task_type, t.pull_request_url,
			t.created_by::text, t.created_by_email,
			t.created_at, t.updated_at, t.completed_at
		from taskflow.tasks t
		join taskflow.boards b on b.id = t.board_id
		join taskflow.workspace_members wm on wm.user_id = $1 and wm.is_active
		where t.deleted_at is null
		  and (
			(b.kind = 'personal' and b.created_by = $1)
			or (b.kind <> 'personal' and (
				wm.role = 'ADMIN'
				or exists (
					select 1 from taskflow.board_members bm
					where bm.board_id = t.board_id and bm.user_id = $1
				)
			))
		  )
		order by t.created_at desc
	`, userID)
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

type UserPatch struct {
	Role     *string
	IsActive *bool
}

func (s *Store) UpdateUser(ctx context.Context, actorID, targetID string, patch UserPatch) (model.Profile, error) {
	if patch.Role == nil && patch.IsActive == nil {
		return model.Profile{}, ErrInvalidAccount
	}
	if patch.Role != nil && !isValidRole(*patch.Role) {
		return model.Profile{}, ErrInvalidRole
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Profile{}, err
	}
	defer tx.Rollback(ctx)

	var currentRole string
	var currentActive bool
	if err := tx.QueryRow(ctx, `
		select role, is_active from taskflow.workspace_members where user_id = $1 for update
	`, targetID).Scan(&currentRole, &currentActive); err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return model.Profile{}, ErrNotFound
		}
		return model.Profile{}, err
	}
	if currentRole == permissions.RoleAdmin && (patch.Role != nil && *patch.Role != permissions.RoleAdmin || patch.IsActive != nil && !*patch.IsActive) {
		var others int
		if err := tx.QueryRow(ctx, `
			select count(*)::int from taskflow.workspace_members
			where role = 'ADMIN' and is_active and user_id <> $1
		`, targetID).Scan(&others); err != nil {
			return model.Profile{}, err
		}
		if others == 0 {
			return model.Profile{}, ErrLastAdmin
		}
	}
	role := currentRole
	active := currentActive
	if patch.Role != nil {
		role = *patch.Role
	}
	if patch.IsActive != nil {
		active = *patch.IsActive
	}
	if _, err := tx.Exec(ctx, `
		update taskflow.workspace_members
		set role = $2, is_active = $3, updated_at = now(),
			sessions_invalid_before = now() - interval '1 second', token_version = token_version + 1
		where user_id = $1
	`, targetID, role, active); err != nil {
		return model.Profile{}, err
	}
	profile, err := s.profileTx(ctx, tx, targetID)
	if err != nil {
		return model.Profile{}, err
	}
	return profile, tx.Commit(ctx)
}

func (s *Store) profileTx(ctx context.Context, tx pgx.Tx, userID string) (model.Profile, error) {
	var profile model.Profile
	err := tx.QueryRow(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.profiles p
		join taskflow.workspace_members wm on wm.user_id = p.user_id
		where p.user_id = $1
	`, userID).Scan(
		&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
		&profile.Role, &profile.IsActive, &profile.CreatedAt,
	)
	if err != nil {
		return model.Profile{}, err
	}
	if profile.Name == "" {
		profile.Name = workspaceName(profile.Email)
	}
	return profile, nil
}

func (s *Store) FindUserByEmail(ctx context.Context, email string) (model.Profile, error) {
	var profile model.Profile
	err := s.pool.QueryRow(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at
		from taskflow.profiles p
		join taskflow.workspace_members wm on wm.user_id = p.user_id
		where lower(p.email) = lower($1)
	`, email).Scan(
		&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
		&profile.Role, &profile.IsActive, &profile.CreatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Profile{}, ErrNotFound
	}
	return profile, err
}

func (s *Store) FindBoardByName(ctx context.Context, name string) (model.Board, error) {
	var board model.Board
	err := s.pool.QueryRow(ctx, `
		select id::text, name, description, kind, tint, icon, pinned, archived,
			created_by::text, created_at, updated_at
		from taskflow.boards where lower(name) = lower($1) order by created_at limit 1
	`, name).Scan(
		&board.ID, &board.Name, &board.Description, &board.Kind, &board.Tint,
		&board.Icon, &board.Pinned, &board.Archived, &board.CreatedBy,
		&board.CreatedAt, &board.UpdatedAt,
	)
	if errors.Is(err, pgx.ErrNoRows) {
		return model.Board{}, ErrNotFound
	}
	return board, err
}

func (s *Store) ListUsers(ctx context.Context) ([]model.UserRow, error) {
	// Personal boards stay private even in the admin user listing, so the
	// board aggregation only joins collaborative boards.
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at,
			coalesce(array_agg(b.id::text) filter (where b.id is not null), '{}'),
			coalesce(array_agg(b.name order by b.name) filter (where b.name is not null), '{}')
		from taskflow.profiles p
		join taskflow.workspace_members wm on wm.user_id = p.user_id
		left join taskflow.board_members bm on bm.user_id = p.user_id
		left join taskflow.boards b on b.id = bm.board_id and b.kind <> '`+permissions.BoardKindPersonal+`'
		group by p.user_id, p.email, p.name, p.avatar_url, wm.role, wm.is_active, p.created_at
		order by p.name, p.email
	`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	users := make([]model.UserRow, 0)
	for rows.Next() {
		var user model.UserRow
		if err := rows.Scan(
			&user.ID, &user.Email, &user.Name, &user.AvatarURL,
			&user.Role, &user.IsActive, &user.CreatedAt,
			&user.BoardIDs, &user.BoardNames,
		); err != nil {
			return nil, err
		}
		if user.Name == "" {
			user.Name = workspaceName(user.Email)
		}
		users = append(users, user)
	}
	return users, rows.Err()
}

func (s *Store) ListUsersPage(ctx context.Context, search, role, status string, page, pageSize int) ([]model.UserRow, int, error) {
	search = strings.TrimSpace(search)
	role = strings.ToUpper(strings.TrimSpace(role))
	status = strings.ToLower(strings.TrimSpace(status))
	offset := (page - 1) * pageSize
	rows, err := s.pool.Query(ctx, `
		with filtered as (
			select p.user_id, p.email, p.name, p.avatar_url, wm.role, wm.is_active, p.created_at
			from taskflow.profiles p
			join taskflow.workspace_members wm on wm.user_id = p.user_id
			where ($1 = '' or p.name ilike '%' || $1 || '%' or p.email ilike '%' || $1 || '%')
			  and ($2 = '' or wm.role = $2)
			  and ($3 = '' or wm.is_active = ($3 = 'active'))
		),
		grouped as (
			select f.user_id, f.email, f.name, f.avatar_url, f.role, f.is_active, f.created_at,
				coalesce(array_agg(b.id::text) filter (where b.id is not null), '{}') as board_ids,
				coalesce(array_agg(b.name order by b.name) filter (where b.name is not null), '{}') as board_names,
				count(*) over()::int as total
			from filtered f
			left join taskflow.board_members bm on bm.user_id = f.user_id
			left join taskflow.boards b on b.id = bm.board_id and b.kind <> '`+permissions.BoardKindPersonal+`'
			group by f.user_id, f.email, f.name, f.avatar_url, f.role, f.is_active, f.created_at
		)
		select user_id::text, email, name, avatar_url, role, is_active, created_at, board_ids, board_names, total
		from grouped
		order by name, email
		limit $4 offset $5
	`, search, role, status, pageSize, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	users := make([]model.UserRow, 0)
	total := 0
	for rows.Next() {
		var user model.UserRow
		if err := rows.Scan(
			&user.ID, &user.Email, &user.Name, &user.AvatarURL,
			&user.Role, &user.IsActive, &user.CreatedAt,
			&user.BoardIDs, &user.BoardNames, &total,
		); err != nil {
			return nil, 0, err
		}
		if user.Name == "" {
			user.Name = workspaceName(user.Email)
		}
		users = append(users, user)
	}
	return users, total, rows.Err()
}

func (s *Store) ListWorkspaceMembersPage(ctx context.Context, search string, page, pageSize int) ([]model.Profile, int, error) {
	offset := (page - 1) * pageSize
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at, count(*) over()::int
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.is_active
		  and ($1 = '' or p.name ilike '%' || $1 || '%' or p.email ilike '%' || $1 || '%')
		order by p.name, p.email
		limit $2 offset $3
	`, strings.TrimSpace(search), pageSize, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	profiles := make([]model.Profile, 0)
	total := 0
	for rows.Next() {
		var profile model.Profile
		if err := rows.Scan(
			&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
			&profile.Role, &profile.IsActive, &profile.CreatedAt, &total,
		); err != nil {
			return nil, 0, err
		}
		if profile.Name == "" {
			profile.Name = workspaceName(profile.Email)
		}
		profiles = append(profiles, profile)
	}
	return profiles, total, rows.Err()
}

func (s *Store) ListBoardMembersPage(ctx context.Context, boardID, search string, page, pageSize int) ([]model.BoardMember, int, error) {
	offset := (page - 1) * pageSize
	rows, err := s.pool.Query(ctx, `
		select bm.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, bm.added_at, count(*) over()::int
		from taskflow.board_members bm
		join taskflow.profiles p on p.user_id = bm.user_id
		join taskflow.workspace_members wm on wm.user_id = bm.user_id
		where bm.board_id = $1
		  and ($2 = '' or p.name ilike '%' || $2 || '%' or p.email ilike '%' || $2 || '%')
		order by p.name, p.email
		limit $3 offset $4
	`, boardID, strings.TrimSpace(search), pageSize, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	members := make([]model.BoardMember, 0)
	total := 0
	for rows.Next() {
		var member model.BoardMember
		if err := rows.Scan(
			&member.UserID, &member.Email, &member.Name, &member.AvatarURL,
			&member.Role, &member.IsActive, &member.AddedAt, &total,
		); err != nil {
			return nil, 0, err
		}
		if member.Name == "" {
			member.Name = workspaceName(member.Email)
		}
		members = append(members, member)
	}
	return members, total, rows.Err()
}

func (s *Store) ListBoardMemberCandidates(ctx context.Context, boardID, search string, includeAdmins bool, page, pageSize int) ([]model.Profile, int, error) {
	offset := (page - 1) * pageSize
	rows, err := s.pool.Query(ctx, `
		select p.user_id::text, p.email, p.name, p.avatar_url,
			wm.role, wm.is_active, p.created_at, count(*) over()::int
		from taskflow.workspace_members wm
		join taskflow.profiles p on p.user_id = wm.user_id
		where wm.is_active
		  and ($1 = '' or p.name ilike '%' || $1 || '%' or p.email ilike '%' || $1 || '%')
		  and ($2 or wm.role <> 'ADMIN')
		  and not exists (
			select 1 from taskflow.board_members bm
			where bm.board_id = $3 and bm.user_id = wm.user_id
		  )
		order by p.name, p.email
		limit $4 offset $5
	`, strings.TrimSpace(search), includeAdmins, boardID, pageSize, offset)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()
	profiles := make([]model.Profile, 0)
	total := 0
	for rows.Next() {
		var profile model.Profile
		if err := rows.Scan(
			&profile.ID, &profile.Email, &profile.Name, &profile.AvatarURL,
			&profile.Role, &profile.IsActive, &profile.CreatedAt, &total,
		); err != nil {
			return nil, 0, err
		}
		if profile.Name == "" {
			profile.Name = workspaceName(profile.Email)
		}
		profiles = append(profiles, profile)
	}
	return profiles, total, rows.Err()
}

func (s *Store) ActiveAdminCount(ctx context.Context) (int, error) {
	var count int
	err := s.pool.QueryRow(ctx, `
		select count(*) from taskflow.workspace_members where role = 'ADMIN' and is_active
	`).Scan(&count)
	return count, err
}

func (s *Store) CreateUser(ctx context.Context, email, name, password, role string) (model.Profile, error) {
	email = strings.ToLower(strings.TrimSpace(email))
	name = strings.TrimSpace(name)
	if email == "" || len(password) < 8 {
		return model.Profile{}, ErrInvalidAccount
	}
	if !isValidRole(role) {
		return model.Profile{}, ErrInvalidRole
	}
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return model.Profile{}, err
	}
	defer tx.Rollback(ctx)

	var exists bool
	if err := tx.QueryRow(ctx, `select exists(select 1 from auth.users where lower(email) = $1)`, email).Scan(&exists); err != nil {
		return model.Profile{}, err
	}
	if exists {
		return model.Profile{}, ErrDuplicateEmail
	}
	var userID string
	err = tx.QueryRow(ctx, `
		insert into auth.users
			(id, instance_id, aud, role, email, encrypted_password, email_confirmed_at,
			 raw_app_meta_data, raw_user_meta_data, created_at, updated_at,
			 confirmation_token, recovery_token, email_change_token_new, email_change)
		values (
			gen_random_uuid(),
			coalesce((select instance_id from auth.users limit 1), '00000000-0000-0000-0000-000000000000'),
			'authenticated', 'authenticated', $1, crypt($2, gen_salt('bf')), now(),
			'{"provider":"email","providers":["email"]}'::jsonb,
			jsonb_build_object('name', $3::text),
			now(), now(), '', '', '', ''
		)
		returning id::text
	`, email, password, name).Scan(&userID)
	if err != nil {
		return model.Profile{}, err
	}
	if _, err := tx.Exec(ctx, `
		insert into auth.identities
			(id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
		values (gen_random_uuid(), $1::uuid, $2, jsonb_build_object('sub', $2::text, 'email', $3::text), 'email', now(), now(), now())
		on conflict (provider, provider_id) do nothing
	`, userID, userID, email); err != nil {
		return model.Profile{}, err
	}
	if _, err := tx.Exec(ctx, `
		insert into taskflow.profiles (user_id, email, name) values ($1, $2, $3)
		on conflict (user_id) do update set email = excluded.email, name = excluded.name, updated_at = now()
	`, userID, email, name); err != nil {
		return model.Profile{}, err
	}
	if _, err := tx.Exec(ctx, `
		insert into taskflow.workspace_members (user_id, role, is_active)
		values ($1, $2, true)
		on conflict (user_id) do update set role = excluded.role, is_active = true, updated_at = now()
	`, userID, role); err != nil {
		return model.Profile{}, err
	}
	profile, err := s.profileTx(ctx, tx, userID)
	if err != nil {
		return model.Profile{}, err
	}
	return profile, tx.Commit(ctx)
}

func (s *Store) ReplaceUserBoards(ctx context.Context, actorID, userID string, boardIDs []string) error {
	tx, err := s.pool.Begin(ctx)
	if err != nil {
		return err
	}
	defer tx.Rollback(ctx)

	// Personal boards are owner-only. Replacing a user's collaborative
	// memberships must not remove them from their own personal boards or add
	// them to somebody else's. Retained memberships are left untouched so the
	// insert below only reports genuinely new board ids to notify.
	if boardIDs == nil {
		// A nil slice encodes as SQL NULL; an empty array keeps the NOT ANY
		// predicate true so every collaborative membership is removed.
		boardIDs = []string{}
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.board_members bm
		using taskflow.boards b
		where bm.board_id = b.id
		  and bm.user_id = $1
		  and b.kind <> '`+permissions.BoardKindPersonal+`'
		  and not (bm.board_id = any($2::uuid[]))
	`, userID, boardIDs); err != nil {
		return err
	}
	for _, boardID := range boardIDs {
		var insertedID string
		err := tx.QueryRow(ctx, `
			insert into taskflow.board_members (board_id, user_id, added_by)
			select b.id, $2, nullif($3, '')::uuid
			from taskflow.boards b
			where b.id = $1 and b.kind <> '`+permissions.BoardKindPersonal+`'
			on conflict (board_id, user_id) do nothing
			returning user_id::text
		`, boardID, userID, actorID).Scan(&insertedID)
		if err != nil && !errors.Is(err, pgx.ErrNoRows) {
			return err
		}
		if insertedID == "" {
			continue
		}
		if err := s.notifyBoardMemberAdded(ctx, tx, boardID, userID, actorID); err != nil {
			return err
		}
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.task_assignees ta
		using taskflow.tasks t
		where ta.task_id = t.id and ta.user_id = $1
		  and not exists (
			select 1 from taskflow.board_members bm
			where bm.board_id = t.board_id and bm.user_id = $1
		  )
	`, userID); err != nil {
		return err
	}
	if _, err := tx.Exec(ctx, `
		delete from taskflow.task_watchers tw
		using taskflow.tasks t
		where tw.task_id = t.id and tw.user_id = $1
		  and not exists (
			select 1 from taskflow.board_members bm
			where bm.board_id = t.board_id and bm.user_id = $1
		  )
	`, userID); err != nil {
		return err
	}
	return tx.Commit(ctx)
}

func (s *Store) AddAudit(ctx context.Context, actorID, action, targetType, targetID string, before, after map[string]any) error {
	if before == nil {
		before = map[string]any{}
	}
	if after == nil {
		after = map[string]any{}
	}
	_, err := s.pool.Exec(ctx, `
		insert into taskflow.audit_log
			(actor_id, action, target_type, target_id, before, after)
		values (nullif($1, '')::uuid, $2, $3, nullif($4, ''), $5, $6)
	`, actorID, action, targetType, targetID, before, after)
	return err
}

func (s *Store) ListAudit(ctx context.Context, limit int) ([]model.AuditEntry, error) {
	if limit <= 0 || limit > 500 {
		limit = 200
	}
	// The audit view is admin-only, so it must not expose another user's
	// personal board through a board, task, or checklist target.
	rows, err := s.pool.Query(ctx, `
		select a.id::text, a.actor_id::text, coalesce(p.name, ''),
			a.action, a.target_type, a.target_id, a.before, a.after, a.created_at
		from taskflow.audit_log a
		left join taskflow.profiles p on p.user_id = a.actor_id
		where not (
			(a.target_type = 'board' and exists (
				select 1 from taskflow.boards b
				where b.id::text = a.target_id and b.kind = '`+permissions.BoardKindPersonal+`'
			))
			or (a.target_type = 'task' and exists (
				select 1 from taskflow.tasks t
				join taskflow.boards b on b.id = t.board_id
				where t.id::text = a.target_id and b.kind = '`+permissions.BoardKindPersonal+`'
			))
			or (a.target_type = 'checklist_item' and exists (
				select 1 from taskflow.checklist_items ci
				join taskflow.tasks t on t.id = ci.task_id
				join taskflow.boards b on b.id = t.board_id
				where ci.id::text = a.target_id and b.kind = '`+permissions.BoardKindPersonal+`'
			))
		)
		order by a.created_at desc
		limit $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	entries := make([]model.AuditEntry, 0)
	for rows.Next() {
		var entry model.AuditEntry
		if err := rows.Scan(
			&entry.ID, &entry.ActorID, &entry.ActorName, &entry.Action,
			&entry.TargetType, &entry.TargetID, &entry.Before, &entry.After, &entry.CreatedAt,
		); err != nil {
			return nil, err
		}
		entries = append(entries, entry)
	}
	return entries, rows.Err()
}

func isValidRole(role string) bool {
	return role == permissions.RoleAdmin || role == permissions.RoleProjectManager || role == permissions.RoleUser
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
