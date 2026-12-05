-- Taskflow RBAC: global roles, membership-only board access, audit, and
-- session invalidation. Idempotent for the schema changes it owns.

-- ---------------------------------------------------------------------------
-- Global account state
-- ---------------------------------------------------------------------------

alter table taskflow.workspace_members
  drop constraint if exists workspace_members_role_check;

update taskflow.workspace_members
set role = case lower(role)
  when 'admin' then 'ADMIN'
  when 'project_manager' then 'PROJECT_MANAGER'
  else 'USER'
end;

alter table taskflow.workspace_members
  alter column role set default 'USER',
  alter column role set not null;

do $$
begin
  alter table taskflow.workspace_members
    add constraint workspace_members_role_check
    check (role in ('ADMIN', 'PROJECT_MANAGER', 'USER'));
exception when duplicate_object then null;
end $$;

alter table taskflow.workspace_members
  add column if not exists is_active boolean not null default true,
  add column if not exists token_version integer not null default 1,
  add column if not exists sessions_invalid_before timestamptz,
  add column if not exists updated_at timestamptz not null default now();

update taskflow.workspace_members
set role = 'ADMIN'
from auth.users u
where workspace_members.user_id = u.id
  and u.email = 'demo@taskflow.local';

alter table taskflow.profiles
  add column if not exists created_at timestamptz not null default now();


-- New auth users must enter the RBAC model as active USER accounts.
create or replace function taskflow.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = taskflow, public
as $$
begin
  insert into taskflow.profiles (user_id, email, name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), initcap(replace(split_part(coalesce(new.email, ''), '@', 1), '.', ' ')))
  )
  on conflict (user_id) do nothing;

  insert into taskflow.workspace_members (user_id, role, is_active)
  values (new.id, 'USER', true)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- New auth users must use the uppercase role vocabulary.
create or replace function taskflow.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = taskflow, public
as $$
begin
  insert into taskflow.profiles (user_id, email, name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(nullif(new.raw_user_meta_data ->> 'name', ''), split_part(coalesce(new.email, ''), '@', 1))
  )
  on conflict (user_id) do nothing;

  insert into taskflow.workspace_members (user_id, role, is_active)
  values (new.id, 'USER', true)
  on conflict (user_id) do nothing;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Board membership: membership only. The old board role is removed after
-- preserving every membership row.
-- ---------------------------------------------------------------------------

alter table taskflow.board_members
  add column if not exists added_by uuid references auth.users (id) on delete set null,
  add column if not exists added_at timestamptz;

update taskflow.board_members bm
set added_by = b.created_by
from taskflow.boards b
where b.id = bm.board_id and bm.added_by is null;

update taskflow.board_members
set added_at = created_at
where added_at is null;

alter table taskflow.board_members
  alter column added_at set default now(),
  alter column added_at set not null;

alter table taskflow.board_members drop column if exists role;

create index if not exists board_members_user_board_idx
  on taskflow.board_members (user_id, board_id);
create index if not exists board_members_board_idx
  on taskflow.board_members (board_id);

create index if not exists task_assignees_user_task_idx
  on taskflow.task_assignees (user_id, task_id);
create index if not exists tasks_board_status_idx
  on taskflow.tasks (board_id, status)
  where deleted_at is null;

-- ---------------------------------------------------------------------------
-- Audit log
-- ---------------------------------------------------------------------------

create table if not exists taskflow.audit_log (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid references auth.users (id) on delete set null,
  action text not null,
  target_type text not null,
  target_id text,
  before jsonb not null default '{}'::jsonb,
  after jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists audit_log_created_idx
  on taskflow.audit_log (created_at desc);
create index if not exists audit_log_actor_idx
  on taskflow.audit_log (actor_id, created_at desc);
create index if not exists audit_log_target_idx
  on taskflow.audit_log (target_type, target_id);

-- ---------------------------------------------------------------------------
-- Active-user access helpers
-- ---------------------------------------------------------------------------

create or replace function taskflow.is_workspace_member(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select exists (
    select 1 from taskflow.workspace_members
    where user_id = uid and is_active
  );
$$;

create or replace function taskflow.is_workspace_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select exists (
    select 1 from taskflow.workspace_members
    where user_id = uid and is_active and role = 'ADMIN'
  );
$$;

create or replace function taskflow.has_board_access(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1
      from taskflow.workspace_members wm
      join taskflow.board_members bm on bm.user_id = wm.user_id
      where wm.user_id = uid and wm.is_active and bm.board_id = bid
    );
$$;

create or replace function taskflow.has_board_write_access(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select exists (
    select 1
    from taskflow.workspace_members wm
    join taskflow.board_members bm on bm.user_id = wm.user_id
    where wm.user_id = uid and wm.is_active and bm.board_id = bid
  );
$$;

create or replace function taskflow.can_manage_board(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1
      from taskflow.workspace_members wm
      join taskflow.board_members bm on bm.user_id = wm.user_id
      where wm.user_id = uid
        and wm.is_active
        and wm.role = 'PROJECT_MANAGER'
        and bm.board_id = bid
    );
$$;

-- Kept for older SQL callers, now management semantics.
create or replace function taskflow.is_board_admin(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$ select taskflow.can_manage_board(uid, bid); $$;

grant execute on function taskflow.is_workspace_member(uuid) to authenticated;
grant execute on function taskflow.is_workspace_admin(uuid) to authenticated;
grant execute on function taskflow.has_board_access(uuid, uuid) to authenticated;
grant execute on function taskflow.has_board_write_access(uuid, uuid) to authenticated;
grant execute on function taskflow.can_manage_board(uuid, uuid) to authenticated;
grant execute on function taskflow.is_board_admin(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- RLS: keep reads scoped to active board members and admins.
-- ---------------------------------------------------------------------------

alter table taskflow.audit_log enable row level security;

drop policy if exists "admins can read audit log" on taskflow.audit_log;
create policy "admins can read audit log"
  on taskflow.audit_log for select to authenticated
  using (taskflow.is_workspace_admin(auth.uid()));

drop policy if exists "board members can read board members" on taskflow.board_members;
create policy "board members can read board members"
  on taskflow.board_members for select to authenticated
  using (taskflow.has_board_access(auth.uid(), board_id));

-- Storage: reads follow board access; deletes are uploader or board manager.
drop policy if exists "taskflow attachments delete" on storage.objects;
create policy "taskflow attachments delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'taskflow-attachments'
    and taskflow.storage_board_id(name) is not null
    and taskflow.has_board_access(auth.uid(), taskflow.storage_board_id(name))
    and (
      owner_id::text = auth.uid()::text
      or taskflow.can_manage_board(auth.uid(), taskflow.storage_board_id(name))
    )
  );

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
begin
  alter table taskflow.audit_log replica identity full;
  begin
    alter publication supabase_realtime add table taskflow.audit_log;
  exception when duplicate_object then null;
  end;
end $$;
