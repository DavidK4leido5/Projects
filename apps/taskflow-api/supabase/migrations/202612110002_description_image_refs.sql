create table if not exists taskflow.description_images (
  storage_path text primary key,
  task_id uuid not null references taskflow.tasks(id) on delete cascade,
  board_id uuid not null references taskflow.boards(id) on delete cascade,
  referenced_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists description_images_orphans_idx
  on taskflow.description_images (created_at)
  where referenced_at is null;

create index if not exists description_images_task_idx
  on taskflow.description_images (task_id);
