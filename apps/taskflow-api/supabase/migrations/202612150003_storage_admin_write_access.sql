-- Workspace admins can access and edit tasks on non-personal boards even
-- without a board_members row, but the Storage upload policy only checked
-- board membership. Align has_board_write_access with has_board_access so
-- admins can upload attachments and description images through the browser.
create or replace function taskflow.has_board_write_access(uid uuid, bid uuid)
returns boolean
language sql
stable
security definer
set search_path = taskflow, public
as $$
  select taskflow.is_workspace_admin(uid)
    or exists (
      select 1
      from taskflow.workspace_members wm
      join taskflow.board_members bm on bm.user_id = wm.user_id
      where wm.user_id = uid and wm.is_active and bm.board_id = bid
    );
$$;

grant execute on function taskflow.has_board_write_access(uuid, uuid) to authenticated;
