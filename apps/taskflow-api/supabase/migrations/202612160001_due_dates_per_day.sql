-- Taskflow date-only due dates: due_at becomes a calendar day instead of a
-- timestamp. Existing timestamptz values convert to their Asia/Manila local
-- date. The legacy hourly due-soon cron and enqueue function are removed; due
-- reminders now live in the daily digest worker. Additive and idempotent where
-- practical. Written but not applied by the API process.

-- Unschedule the legacy hourly due-soon reminder if pg_cron is present. The
-- cron schema may be absent in local or preview databases.
do $$
declare
  job_id bigint;
begin
  if to_regclass('cron.job') is not null then
    for job_id in
      select jobid from cron.job where jobname = 'taskflow-due-reminders'
    loop
      perform cron.unschedule(job_id);
    end loop;
  end if;
end $$;

drop function if exists taskflow.enqueue_due_reminders();
drop index if exists taskflow.tasks_due_reminder_idx;

-- Convert existing timestamptz values to their local calendar date. Skip when
-- a rerun finds the column already typed as date.
do $$
begin
  if exists (
    select 1
    from information_schema.columns
    where table_schema = 'taskflow'
      and table_name = 'tasks'
      and column_name = 'due_at'
      and data_type <> 'date'
  ) then
    alter table taskflow.tasks
      alter column due_at type date
      using (due_at at time zone 'Asia/Manila')::date;
  end if;
end $$;

alter table taskflow.tasks drop column if exists reminder_sent_at;

create index if not exists tasks_due_date_idx
  on taskflow.tasks (due_at)
  where deleted_at is null and status <> 'done';
