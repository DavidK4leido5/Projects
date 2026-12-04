-- Multi-board Kanban support for the Taskflow React UI.

create table if not exists taskflow.boards (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '',
  kind text not null default 'team' check (kind in ('personal', 'team', 'project')),
  tint text not null default 'violet',
  icon text not null default 'kanban',
  pinned boolean not null default false,
  archived boolean not null default false,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table taskflow.tasks add column if not exists board_id uuid references taskflow.boards (id) on delete cascade;
alter table taskflow.tasks add column if not exists subtitle text not null default '';

alter table taskflow.tasks drop constraint if exists tasks_status_check;
alter table taskflow.tasks add constraint tasks_status_check
  check (status in ('backlog', 'todo', 'in_progress', 'in_review', 'done'));

alter table taskflow.tasks drop constraint if exists tasks_priority_check;
alter table taskflow.tasks add constraint tasks_priority_check
  check (priority in ('low', 'medium', 'high', 'urgent'));

-- Give existing single-board tasks a board without dropping data.
do $$
declare
  creator record;
  new_board uuid;
begin
  for creator in
    select distinct created_by from taskflow.tasks where board_id is null
  loop
    insert into taskflow.boards (name, description, kind, created_by)
    values ('My Board', 'Tasks from the original Taskflow board.', 'team', creator.created_by)
    returning id into new_board;

    update taskflow.tasks
    set board_id = new_board
    where created_by = creator.created_by and board_id is null;
  end loop;
end $$;

create table if not exists taskflow.checklist_items (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  label text not null check (char_length(label) between 1 and 240),
  completed boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists checklist_items_task_idx
  on taskflow.checklist_items (task_id, position);

create table if not exists taskflow.labels (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  tone text not null default 'slate',
  created_at timestamptz not null default now()
);

insert into taskflow.labels (name, tone) values
  ('Design', 'violet'),
  ('Engineering', 'blue'),
  ('Content', 'amber'),
  ('Operations', 'emerald'),
  ('Research', 'rose'),
  ('Client', 'orange')
on conflict (name) do nothing;

create table if not exists taskflow.task_labels (
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  label_id uuid not null references taskflow.labels (id) on delete cascade,
  primary key (task_id, label_id)
);

create table if not exists taskflow.comments (
  id uuid primary key default gen_random_uuid(),
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  author_id uuid not null references auth.users (id) on delete cascade,
  author_email text not null default '',
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create index if not exists comments_task_idx on taskflow.comments (task_id, created_at);

create table if not exists taskflow.task_assignees (
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  email text not null default '',
  primary key (task_id, user_id)
);

alter table taskflow.boards enable row level security;
alter table taskflow.checklist_items enable row level security;
alter table taskflow.labels enable row level security;
alter table taskflow.task_labels enable row level security;
alter table taskflow.comments enable row level security;
alter table taskflow.task_assignees enable row level security;

drop policy if exists "authenticated users can read boards" on taskflow.boards;
create policy "authenticated users can read boards"
  on taskflow.boards for select to authenticated using (true);

drop policy if exists "authenticated users can read labels" on taskflow.labels;
create policy "authenticated users can read labels"
  on taskflow.labels for select to authenticated using (true);

grant usage on schema taskflow to authenticated;
grant select on taskflow.boards to authenticated;
grant select on taskflow.checklist_items to authenticated;
grant select on taskflow.labels to authenticated;
grant select on taskflow.task_labels to authenticated;
grant select on taskflow.comments to authenticated;
grant select on taskflow.task_assignees to authenticated;

create index if not exists tasks_board_idx on taskflow.tasks (board_id, status)
  where deleted_at is null;
