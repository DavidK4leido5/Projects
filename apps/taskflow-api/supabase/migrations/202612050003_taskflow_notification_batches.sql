-- Batched Taskflow notifications. Adds the notification event outbox, batch
-- columns on notifications/email_log, and the per-batch idempotency indexes.
-- Additive and idempotent. The API emits events; a flush loop in the Go
-- workers groups them per task and writes one notification per recipient.

create table if not exists taskflow.notification_events (
  id uuid primary key default gen_random_uuid(),
  board_id uuid not null references taskflow.boards (id) on delete cascade,
  task_id uuid not null references taskflow.tasks (id) on delete cascade,
  actor_id uuid not null,
  type text not null,
  payload jsonb not null default '{}'::jsonb,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  batch_id uuid
);

-- The flush scans pending events per task; the batch index supports retention
-- and debugging queries.
create index if not exists notification_events_pending_idx
  on taskflow.notification_events (task_id, occurred_at)
  where batch_id is null;
create index if not exists notification_events_batch_idx
  on taskflow.notification_events (batch_id);

-- Server-only outbox. No policies and no browser grants.
alter table taskflow.notification_events enable row level security;
revoke all on taskflow.notification_events from authenticated;
revoke all on taskflow.notification_events from anon;

-- Batched notification rows. event_id stays for legacy due-reminder rows;
-- batch rows leave it null and identify themselves with batch_id.
alter table taskflow.notifications
  add column if not exists batch_id uuid,
  add column if not exists board_id uuid references taskflow.boards (id) on delete set null,
  add column if not exists actor_id uuid,
  add column if not exists kinds text[] not null default '{}'::text[],
  add column if not exists payload jsonb not null default '{}'::jsonb;

alter table taskflow.notifications alter column event_id drop not null;

do $$
begin
  alter table taskflow.notifications drop constraint if exists notifications_event_id_key;
exception when undefined_object then null;
end $$;

-- Keep legacy per-event idempotency without the old NOT NULL unique constraint.
create unique index if not exists notifications_event_id_legacy_idx
  on taskflow.notifications (event_id)
  where event_id is not null;

create unique index if not exists notifications_batch_user_idx
  on taskflow.notifications (batch_id, user_id)
  where batch_id is not null;

create index if not exists notifications_board_idx
  on taskflow.notifications (board_id)
  where board_id is not null;

-- The browser may only mark its own notifications read. Batch fields are
-- server-owned, so replace the old table-level update grant with a column one.
revoke update on taskflow.notifications from authenticated;
grant update (read_at) on taskflow.notifications to authenticated;

-- Batch email rows share the email_log claim/mark flow with legacy reminders.
alter table taskflow.email_log
  add column if not exists batch_id uuid;

alter table taskflow.email_log alter column event_id drop not null;

create unique index if not exists email_log_batch_to_idx
  on taskflow.email_log (batch_id, to_email)
  where batch_id is not null;
