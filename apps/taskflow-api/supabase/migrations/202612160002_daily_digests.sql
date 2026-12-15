-- Daily digest delivery ledger. One row per user per local digest date claims
-- the send so repeated ticks and restarts cannot double-send.
create table if not exists taskflow.daily_digests (
  user_id uuid not null references auth.users (id) on delete cascade,
  digest_date date not null,
  notification_id uuid references taskflow.notifications (id) on delete set null,
  email_status text not null default 'pending'
    check (email_status in ('pending', 'sent', 'failed', 'skipped')),
  email_provider_id text,
  email_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, digest_date)
);

-- Supports the daily send report and finding rows left pending/failed.
create index if not exists daily_digests_date_status_idx
  on taskflow.daily_digests (digest_date, email_status);

-- Server-only ledger. No browser policies and no authenticated/anon grants.
alter table taskflow.daily_digests enable row level security;
revoke all on taskflow.daily_digests from authenticated;
revoke all on taskflow.daily_digests from anon;
