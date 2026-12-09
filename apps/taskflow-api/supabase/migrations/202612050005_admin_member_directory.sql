-- Restrict the workspace member directory to admins. Non-admin collaborators
-- only see board peers through board-scoped APIs and the scoped bootstrap.
drop policy if exists "workspace members can read profiles" on taskflow.profiles;
create policy "admins can read profiles"
  on taskflow.profiles for select to authenticated
  using (taskflow.is_workspace_admin(auth.uid()));

drop policy if exists "workspace members can read workspace members" on taskflow.workspace_members;
create policy "admins can read workspace members"
  on taskflow.workspace_members for select to authenticated
  using (taskflow.is_workspace_admin(auth.uid()));
