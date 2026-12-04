-- Roll back the Taskflow RBAC migration. Preserves board membership rows.

-- Restore the board-level role column.
alter table taskflow.board_members
  add column if not exists role text not null default 'member';

do $$
begin
  alter table taskflow.board_members
    add constraint board_members_role_check
    check (role in ('admin', 'member', 'viewer'));
exception when duplicate_object then null;
end $$;

update taskflow.board_members
set role = case
  when exists (
    select 1 from taskflow.workspace_members wm
    where wm.user_id = board_members.user_id and wm.role = 'ADMIN'
  ) then 'admin'
  else 'member'
end;

alter table taskflow.board_members drop column if exists added_by;
alter table taskflow.board_members drop column if exists added_at;

drop index if exists taskflow.board_members_user_board_idx;
drop index if exists taskflow.board_members_board_idx;
drop index if exists taskflow.task_assignees_user_task_idx;
drop index if exists taskflow.tasks_board_status_idx;

-- Restore lowercase global roles.
alter table taskflow.workspace_members
  drop constraint if exists workspace_members_role_check;

update taskflow.workspace_members
set role = case role
  when 'ADMIN' then 'admin'
  when 'PROJECT_MANAGER' then 'member'
  else 'member'
end;

alter table taskflow.workspace_members
  alter column role set default 'member';

do $$
begin
  alter table taskflow.workspace_members
    add constraint workspace_members_role_check
    check (role in ('admin', 'member'));
exception when duplicate_object then null;
end $$;

alter table taskflow.workspace_members
  drop column if exists is_active,
  drop column if exists token_version,
  drop column if exists sessions_invalid_before,
  drop column if exists updated_at;

drop table if exists taskflow.audit_log;

-- Restore the previous access helper semantics.
create or replace function taskflow.is_workspace_member(uid uuid)
returns boolean language sql stable security definer set search_path = taskflow, public
as $$ select exists (select 1 from taskflow.workspace_members where user_id = uid); $$;

create or replace function taskflow.is_workspace_admin(uid uuid)
returns boolean language sql stable security definer set search_path = taskflow, public
as $$ select exists (select 1 from taskflow.workspace_members where user_id = uid and role = 'admin'); $$;

create or replace function taskflow.has_board_access(uid uuid, bid uuid)
returns boolean language sql stable security definer set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (select 1 from taskflow.board_members bm where bm.board_id = bid and bm.user_id = uid);
$$;

create or replace function taskflow.has_board_write_access(uid uuid, bid uuid)
returns boolean language sql stable security definer set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1 from taskflow.board_members bm
      where bm.board_id = bid and bm.user_id = uid and bm.role in ('admin', 'member')
    );
$$;

create or replace function taskflow.is_board_admin(uid uuid, bid uuid)
returns boolean language sql stable security definer set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1 from taskflow.board_members bm
      where bm.board_id = bid and bm.user_id = uid and bm.role = 'admin'
    );
$$;

drop policy if exists "taskflow attachments delete" on storage.objects;
create policy "taskflow attachments delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'taskflow-attachments'
    and taskflow.storage_board_id(name) is not null
    and taskflow.has_board_access(auth.uid(), taskflow.storage_board_id(name))
    and (
      owner_id::text = auth.uid()::text
      or taskflow.is_board_admin(auth.uid(), taskflow.storage_board_id(name))
    )
  );

drop function if exists taskflow.can_manage_board(uuid, uuid);
