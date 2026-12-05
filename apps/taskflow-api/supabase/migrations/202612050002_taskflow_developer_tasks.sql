-- Developer tasks: task type, pull request URL, and per-checklist commit SHA.
-- Existing tasks stay generic; only the new columns and checks are added.

alter table taskflow.tasks
  add column if not exists task_type text not null default 'generic',
  add column if not exists pull_request_url text;

alter table taskflow.tasks
  drop constraint if exists tasks_task_type_check;
alter table taskflow.tasks
  add constraint tasks_task_type_check
  check (task_type in ('generic', 'developer'));

alter table taskflow.checklist_items
  add column if not exists commit_sha text;

alter table taskflow.checklist_items
  drop constraint if exists checklist_items_commit_sha_check;
alter table taskflow.checklist_items
  add constraint checklist_items_commit_sha_check
  check (commit_sha is null or commit_sha ~ '^[0-9a-f]{7,40}$');
