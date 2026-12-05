-- Roll back the developer task migration.

alter table taskflow.checklist_items
  drop constraint if exists checklist_items_commit_sha_check;
alter table taskflow.checklist_items
  drop column if exists commit_sha;

alter table taskflow.tasks
  drop constraint if exists tasks_task_type_check;
alter table taskflow.tasks
  drop column if exists task_type,
  drop column if exists pull_request_url;
