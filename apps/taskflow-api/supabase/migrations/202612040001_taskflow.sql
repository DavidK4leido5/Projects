-- Taskflow schema, queues, realtime publication, and scheduled reminders.
-- Apply with Supabase CLI after linking the task-management-event-driven project.

create extension if not exists pgmq;
create extension if not exists pg_cron;

create schema if not exists taskflow;

create table if not exists taskflow.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  status text not null default 'todo' check (status in ('todo', 'in_progress', 'done')),
  priority text not null default 'medium' check (priority in ('low', 'medium', 'high')),
  due_at timestamptz,
  notify_email text,
  created_by uuid not null references auth.users (id) on delete cascade,
  created_by_email text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  reminder_sent_at timestamptz,
  deleted_at timestamptz
);

create index if not exists tasks_created_at_idx on taskflow.tasks (created_at desc);
create index if not exists tasks_due_reminder_idx on taskflow.tasks (due_at)
  where deleted_at is null and status <> 'done' and reminder_sent_at is null;

create table if not exists taskflow.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  task_id uuid references taskflow.tasks (id) on delete set null,
  event_id uuid not null unique,
  kind text not null,
  title text not null,
  body text not null default '',
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists notifications_user_created_idx
  on taskflow.notifications (user_id, created_at desc);

create table if not exists taskflow.email_log (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null unique,
  task_id uuid,
  to_email text not null,
  subject text not null,
  status text not null default 'pending' check (status in ('pending', 'sent', 'failed')),
  provider_id text,
  error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists taskflow.processed_events (
  consumer text not null,
  event_id uuid not null,
  processed_at timestamptz not null default now(),
  primary key (consumer, event_id)
);

-- The API writes through the service role, so RLS is primarily for the
-- browser's Realtime subscriptions.
alter table taskflow.tasks enable row level security;
alter table taskflow.notifications enable row level security;
alter table taskflow.email_log enable row level security;
alter table taskflow.processed_events enable row level security;

drop policy if exists "authenticated users can read tasks" on taskflow.tasks;
create policy "authenticated users can read tasks"
  on taskflow.tasks for select
  to authenticated
  using (deleted_at is null);

drop policy if exists "users can read their notifications" on taskflow.notifications;
create policy "users can read their notifications"
  on taskflow.notifications for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "users can mark their notifications read" on taskflow.notifications;
create policy "users can mark their notifications read"
  on taskflow.notifications for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant usage on schema taskflow to authenticated;
grant select on taskflow.tasks to authenticated;
grant select, update on taskflow.notifications to authenticated;

-- Expose the taskflow schema to PostgREST so the browser can read
-- notifications directly while RLS scopes every row.
alter role authenticator set pgrst.db_schemas = 'public, storage, graphql_public, taskflow';
notify pgrst, 'reload config';

alter table taskflow.tasks replica identity full;
alter table taskflow.notifications replica identity full;

do $$
begin
  alter publication supabase_realtime add table taskflow.tasks;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table taskflow.notifications;
exception when duplicate_object then null;
end $$;

-- Supabase Queues / PGMQ. Queue tables live in the pgmq schema.
do $$
begin
  perform pgmq.create('notification_queue');
exception when duplicate_table or duplicate_object then null;
end $$;

do $$
begin
  perform pgmq.create('email_queue');
exception when duplicate_table or duplicate_object then null;
end $$;

-- Enqueue due-soon events. The task row is updated before the send, so a
-- repeated cron run cannot enqueue the same reminder twice.
create or replace function taskflow.enqueue_due_reminders()
returns void
language plpgsql
security definer
set search_path = taskflow, pgmq, public
as $$
declare
  task_record taskflow.tasks%rowtype;
  event jsonb;
begin
  for task_record in
    select *
    from taskflow.tasks
    where deleted_at is null
      and status <> 'done'
      and due_at is not null
      and due_at > now() - interval '1 day'
      and due_at <= now() + interval '1 hour'
      and reminder_sent_at is null
    for update skip locked
  loop
    update taskflow.tasks
      set reminder_sent_at = now(), updated_at = now()
      where id = task_record.id;

    event := jsonb_build_object(
      'id', gen_random_uuid()::text,
      'type', 'task.due_soon',
      'occurredAt', now(),
      'actorId', task_record.created_by::text,
      'task', jsonb_build_object(
        'id', task_record.id::text,
        'title', task_record.title,
        'description', task_record.description,
        'status', task_record.status,
        'priority', task_record.priority,
        'dueAt', task_record.due_at,
        'notifyEmail', task_record.notify_email,
        'createdBy', task_record.created_by::text,
        'createdByEmail', task_record.created_by_email,
        'createdAt', task_record.created_at,
        'updatedAt', task_record.updated_at,
        'completedAt', task_record.completed_at
      )
    );

    perform pgmq.send('notification_queue', event);
    perform pgmq.send('email_queue', event);
  end loop;
end;
$$;

select cron.schedule(
  'taskflow-due-reminders',
  '* * * * *',
  $$select taskflow.enqueue_due_reminders()$$
) where not exists (
  select 1 from cron.job where jobname = 'taskflow-due-reminders'
);