-- Taskflow collaboration: workspace roles, board membership, discussion,
-- activity, watchers, read state, and attachments.
-- This migration is written but intentionally not applied by the API process.

-- ---------------------------------------------------------------------------
-- Profiles, workspace roles, board membership
-- ---------------------------------------------------------------------------

create table if not exists taskflow.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  email text not null default '',
  name text not null default '',
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists taskflow.workspace_members (
  user_id uuid primary key references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member')),
  created_at timestamptz not null default now()
);

create table if not exists taskflow.board_members (
  board_id uuid not null references taskflow.boards (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role text not null default 'member' check (role in ('admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  primary key (board_id, user_id)
);

create index if not exists board_members_user_idx
  on taskflow.board_members (user_id, board_id);
create index if not exists profiles_email_idx on taskflow.profiles (email);

insert into taskflow.profiles (user_id, email, name)
select
  u.id,
  coalesce(u.email, ''),
  coalesce(nullif(u.raw_user_meta_data ->> 'name', ''), split_part(coalesce(u.email, ''), '@', 1))
from auth.users u
on conflict (user_id) do update
  set email = excluded.email,
      name = case when taskflow.profiles.name = '' then excluded.name else taskflow.profiles.name end,
      updated_at = now();

update taskflow.profiles
set name = initcap(replace(replace(replace(split_part(email, '@', 1), '.', ' '), '_', ' '), '-', ' '))
where email <> '' and (name = '' or name = split_part(email, '@', 1));

insert into taskflow.workspace_members (user_id, role)
select id, 'member' from auth.users
on conflict (user_id) do nothing;

update taskflow.workspace_members wm
set role = 'admin'
from auth.users u
where wm.user_id = u.id
  and u.email = 'demo@taskflow.local';

insert into taskflow.board_members (board_id, user_id, role)
select id, created_by, 'admin' from taskflow.boards
on conflict (board_id, user_id) do nothing;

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

  insert into taskflow.workspace_members (user_id, role)
  values (new.id, 'member')
  on conflict (user_id) do nothing;

  return new;
end;
$$;

drop trigger if exists taskflow_on_auth_user_created on auth.users;
create trigger taskflow_on_auth_user_created
  after insert on auth.users
  for each row execute function taskflow.handle_new_auth_user();

-- ---------------------------------------------------------------------------
-- Discussion comments, activity, watchers, read state
-- ---------------------------------------------------------------------------

alter table taskflow.comments
  add column if not exists parent_id uuid references taskflow.comments (id) on delete cascade,
  add column if not exists kind text not null default 'comment' check (kind in ('comment', 'post')),
  add column if not exists title text not null default '',
  add column if not exists body_html text not null default '',
  add column if not exists plain_text text not null default '',
  add column if not exists mentions uuid[] not null default '{}',
  add column if not exists assignee_id uuid references auth.users (id) on delete set null,
  add column if not exists resolved boolean not null default false,
  add column if not exists resolved_by uuid references auth.users (id) on delete set null,
  add column if not exists resolved_at timestamptz,
  add column if not exists pinned boolean not null default false,
  add column if not exists edited_at timestamptz,
  add column if not exists deleted_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

alter table taskflow.comments drop constraint if exists comments_body_check;
alter table taskflow.comments add constraint comments_body_check
  check (char_length(body) between 0 and 20000);

-- Backfill rich text columns for comments created before the discussion panel.
update taskflow.comments
set plain_text = body,
    body_html = '<p>' || replace(replace(replace(body, '&', '&amp;'), '<', '&lt;'), '>', '&gt;') || '</p>'
where plain_text = '' and body <> '';

create index if not exists comments_task_created_idx
  on taskflow.comments (task_id, created_at);
create index if not exists comments_parent_idx
  on taskflow.comments (parent_id, created_at);
create index if not exists comments_plain_text_idx
  on taskflow.comments using gin (to_tsvector('simple', plain_text));

create table if not exists taskflow.comment_reads (
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  last_read_at timestamptz not null default now(),
  primary key (user_id, task_id)
);

create table if not exists taskflow.task_watchers (
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create table if not exists taskflow.task_activity (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete cascade,
  actor_email text not null default '',
  type text not null,
  text text not null default '',
  payload jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists task_activity_task_idx
  on taskflow.task_activity (task_id, created_at);

create table if not exists taskflow.attachments (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references taskflow.boards (id) on delete cascade,
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  comment_id uuid references taskflow.comments (id) on delete cascade,
  uploaded_by uuid not null references auth.users (id) on delete cascade,
  uploaded_by_email text not null default '',
  storage_path text not null unique,
  file_name text not null,
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0),
  width integer,
  height integer,
  duration_sec numeric(10, 3),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);

create index if not exists attachments_task_idx
  on taskflow.attachments (task_id, created_at) where deleted_at is null;
create index if not exists attachments_comment_idx
  on taskflow.attachments (comment_id, created_at) where deleted_at is null;

create index if not exists task_watchers_user_idx on taskflow.task_watchers (user_id, task_id);

-- ---------------------------------------------------------------------------
-- Access helpers used by RLS and storage policies
-- ---------------------------------------------------------------------------

create or replace function taskflow.is_workspace_member(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select exists (select 1 from taskflow.workspace_members where user_id = uid);
$$;

create or replace function taskflow.is_workspace_admin(uid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select exists (
    select 1 from taskflow.workspace_members where user_id = uid and role = 'admin'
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
      select 1 from taskflow.board_members bm
      where bm.board_id = bid and bm.user_id = uid
    );
$$;

create or replace function taskflow.is_board_admin(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1 from taskflow.board_members bm
      where bm.board_id = bid and bm.user_id = uid and bm.role = 'admin'
    );
$$;

create or replace function taskflow.has_board_write_access(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1 from taskflow.board_members bm
      where bm.board_id = bid and bm.user_id = uid and bm.role in ('admin', 'member')
    );
$$;

create or replace function taskflow.storage_board_id(object_name text)
returns uuid
language plpgsql
immutable
as $$
begin
  if object_name ~ '^boards/[0-9a-fA-F-]{36}/' then
    return split_part(object_name, '/', 2)::uuid;
  end if;
  return null;
end;
$$;

grant execute on function taskflow.is_workspace_member(uuid) to authenticated;
grant execute on function taskflow.is_workspace_admin(uuid) to authenticated;
grant execute on function taskflow.has_board_access(uuid, uuid) to authenticated;
grant execute on function taskflow.is_board_admin(uuid, uuid) to authenticated;
grant execute on function taskflow.has_board_write_access(uuid, uuid) to authenticated;
grant execute on function taskflow.storage_board_id(text) to authenticated;

-- ---------------------------------------------------------------------------
-- Storage bucket and policies
-- ---------------------------------------------------------------------------

do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values (
      'taskflow-attachments',
      'taskflow-attachments',
      false,
      26214400,
      array[
        'image/jpeg', 'image/png', 'image/webp', 'image/gif',
        'application/pdf',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/plain', 'text/markdown', 'application/zip'
      ]
    )
    on conflict (id) do update
      set public = false,
          file_size_limit = excluded.file_size_limit,
          allowed_mime_types = excluded.allowed_mime_types;
  end if;
end $$;

drop policy if exists "taskflow attachments read" on storage.objects;
create policy "taskflow attachments read"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'taskflow-attachments'
    and taskflow.storage_board_id(name) is not null
    and taskflow.has_board_access(auth.uid(), taskflow.storage_board_id(name))
  );

drop policy if exists "taskflow attachments upload" on storage.objects;
create policy "taskflow attachments upload"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'taskflow-attachments'
    and taskflow.storage_board_id(name) is not null
    and taskflow.has_board_write_access(auth.uid(), taskflow.storage_board_id(name))
  );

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

-- ---------------------------------------------------------------------------
-- RLS: API writes stay on the service role; authenticated reads are scoped.
-- ---------------------------------------------------------------------------

alter table taskflow.profiles enable row level security;
alter table taskflow.workspace_members enable row level security;
alter table taskflow.board_members enable row level security;
alter table taskflow.comments enable row level security;
alter table taskflow.comment_reads enable row level security;
alter table taskflow.task_watchers enable row level security;
alter table taskflow.task_activity enable row level security;
alter table taskflow.attachments enable row level security;

drop policy if exists "authenticated users can read tasks" on taskflow.tasks;
drop policy if exists "authenticated users can read boards" on taskflow.boards;
drop policy if exists "authenticated users can read labels" on taskflow.labels;

drop policy if exists "authenticated users can manage boards" on taskflow.boards;
drop policy if exists "authenticated users can manage tasks" on taskflow.tasks;
drop policy if exists "authenticated users can manage checklist_items" on taskflow.checklist_items;
drop policy if exists "authenticated users can manage task_labels" on taskflow.task_labels;
drop policy if exists "authenticated users can manage comments" on taskflow.comments;
drop policy if exists "authenticated users can manage task_assignees" on taskflow.task_assignees;

create policy "workspace members can read profiles"
  on taskflow.profiles for select to authenticated
  using (taskflow.is_workspace_member(auth.uid()));

create policy "workspace members can read workspace members"
  on taskflow.workspace_members for select to authenticated
  using (taskflow.is_workspace_member(auth.uid()));

create policy "board members can read board members"
  on taskflow.board_members for select to authenticated
  using (taskflow.has_board_access(auth.uid(), board_id));

create policy "board members can read boards"
  on taskflow.boards for select to authenticated
  using (taskflow.has_board_access(auth.uid(), id));

create policy "board members can read tasks"
  on taskflow.tasks for select to authenticated
  using (taskflow.has_board_access(auth.uid(), board_id));

create policy "board members can read checklist items"
  on taskflow.checklist_items for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "board members can read task labels"
  on taskflow.task_labels for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "workspace members can read labels"
  on taskflow.labels for select to authenticated
  using (taskflow.is_workspace_member(auth.uid()));

create policy "board members can read comments"
  on taskflow.comments for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "board members can read assignees"
  on taskflow.task_assignees for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "board members can read watchers"
  on taskflow.task_watchers for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "board members can read activity"
  on taskflow.task_activity for select to authenticated
  using (
    exists (
      select 1 from taskflow.tasks t
      where t.id = task_id and taskflow.has_board_access(auth.uid(), t.board_id)
    )
  );

create policy "board members can read attachments"
  on taskflow.attachments for select to authenticated
  using (taskflow.has_board_access(auth.uid(), board_id));

create policy "users can read their own comment read state"
  on taskflow.comment_reads for select to authenticated
  using (user_id = auth.uid());

grant usage on schema taskflow to authenticated;

grant select on taskflow.profiles, taskflow.workspace_members, taskflow.board_members,
  taskflow.boards, taskflow.tasks, taskflow.checklist_items, taskflow.labels,
  taskflow.task_labels, taskflow.comments, taskflow.task_assignees,
  taskflow.comment_reads, taskflow.task_watchers, taskflow.task_activity,
  taskflow.attachments
  to authenticated;

revoke insert, update, delete on taskflow.boards, taskflow.tasks,
  taskflow.checklist_items, taskflow.labels, taskflow.task_labels,
  taskflow.comments, taskflow.task_assignees, taskflow.board_members,
  taskflow.workspace_members, taskflow.profiles, taskflow.comment_reads,
  taskflow.task_watchers, taskflow.task_activity, taskflow.attachments
  from authenticated;

-- ---------------------------------------------------------------------------
-- Realtime
-- ---------------------------------------------------------------------------

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'profiles', 'workspace_members', 'board_members', 'comments',
    'comment_reads', 'task_watchers', 'task_activity', 'attachments'
  ]
  loop
    execute format('alter table taskflow.%I replica identity full', table_name);
    begin
      execute format('alter publication supabase_realtime add table taskflow.%I', table_name);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
