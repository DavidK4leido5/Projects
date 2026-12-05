-- Roll back batched Taskflow notifications. Batch rows cannot satisfy the
-- original event_id NOT NULL columns, so they are removed before the columns
-- are restored.

revoke update (read_at) on taskflow.notifications from authenticated;
grant update on taskflow.notifications to authenticated;

drop index if exists taskflow.notifications_batch_user_idx;
drop index if exists taskflow.notifications_event_id_legacy_idx;
drop index if exists taskflow.notifications_board_idx;
drop index if exists taskflow.email_log_batch_to_idx;

delete from taskflow.notifications where batch_id is not null;
delete from taskflow.email_log where batch_id is not null;

alter table taskflow.notifications
  drop column if exists batch_id,
  drop column if exists board_id,
  drop column if exists actor_id,
  drop column if exists kinds,
  drop column if exists payload;

alter table taskflow.email_log drop column if exists batch_id;

alter table taskflow.notifications alter column event_id set not null;
alter table taskflow.email_log alter column event_id set not null;

do $$
begin
  alter table taskflow.notifications
    add constraint notifications_event_id_key unique (event_id);
exception when duplicate_table or duplicate_object then null;
end $$;

drop table if exists taskflow.notification_events;
