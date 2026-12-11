-- Description images live under a dedicated prefix. Board writers may delete
-- them because the API uses the editor's token for lifecycle cleanup.
drop policy if exists "taskflow description images delete" on storage.objects;
create policy "taskflow description images delete"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'taskflow-attachments'
    and name like 'boards/%/tasks/%/description/%'
    and taskflow.storage_board_id(name) is not null
    and taskflow.has_board_write_access(auth.uid(), taskflow.storage_board_id(name))
  );
