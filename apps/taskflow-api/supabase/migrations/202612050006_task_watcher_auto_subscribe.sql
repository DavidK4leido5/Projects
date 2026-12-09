-- Assignees automatically follow their task. Manual follows are marked
-- auto_subscribed=false so unassigning does not remove them.
alter table taskflow.task_watchers
  add column if not exists auto_subscribed boolean not null default false;

insert into taskflow.task_watchers (task_id, user_id, auto_subscribed)
select task_id, user_id, true from taskflow.task_assignees
on conflict (task_id, user_id) do nothing;
