-- Broadcast every UI table so browsers receive cross-session updates.

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'boards', 'tasks', 'checklist_items', 'task_labels', 'comments', 'task_assignees', 'labels'
  ]
  loop
    execute format('alter table taskflow.%I replica identity full', table_name);
    begin
      execute format('alter publication supabase_realtime add table taskflow.%I', table_name);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
