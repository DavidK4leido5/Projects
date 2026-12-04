-- Allow the signed-in React client to read and write UI data directly when
-- the Go API is unavailable. The Go API keeps using the service role.

grant usage on schema taskflow to authenticated;
grant select, insert, update, delete on taskflow.boards to authenticated;
grant select, insert, update, delete on taskflow.tasks to authenticated;
grant select, insert, update, delete on taskflow.checklist_items to authenticated;
grant select on taskflow.labels to authenticated;
grant select, insert, update, delete on taskflow.task_labels to authenticated;
grant select, insert, update, delete on taskflow.comments to authenticated;
grant select, insert, update, delete on taskflow.task_assignees to authenticated;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'boards', 'tasks', 'checklist_items', 'task_labels', 'comments', 'task_assignees'
  ]
  loop
    execute format('drop policy if exists "authenticated users can manage %s" on taskflow.%I', table_name, table_name);
    execute format(
      'create policy "authenticated users can manage %s" on taskflow.%I for all to authenticated using (true) with check (true)',
      table_name, table_name
    );
  end loop;
end $$;
