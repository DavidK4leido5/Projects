# RBAC manual QA

Seed accounts use password `TaskflowDemo123!` (or `SEED_PASSWORD`):

| Account              | Role            | Boards                          |
| -------------------- | --------------- | ------------------------------- |
| admin@taskflow.local | ADMIN           | all                             |
| pm1@taskflow.local   | PROJECT_MANAGER | Product Launch, Website Refresh |
| pm2@taskflow.local   | PROJECT_MANAGER | Product Launch, Operations      |
| user1@taskflow.local | USER            | Product Launch, Website Refresh |
| user2@taskflow.local | USER            | Product Launch                  |
| user3@taskflow.local | USER            | Operations                      |
| demo@taskflow.local  | ADMIN           | Product Launch, Website Refresh |

## ADMIN

- [ ] Sees all three boards in the sidebar and board list.
- [ ] Can create a board.
- [ ] Can open board settings, archive, and delete a board.
- [ ] Can create, edit, move, assign, and delete tasks.
- [ ] Can add and remove board members, including Admins.
- [ ] Can open /admin/users.
- [ ] Can create a user, change a role, deactivate/reactivate, and assign boards.
- [ ] Cannot demote or deactivate the last active admin or change their own role.

## PROJECT_MANAGER

- [ ] Sees only member boards.
- [ ] Can create a board and becomes a member.
- [ ] Can create, edit, move, assign, and delete tasks on member boards.
- [ ] Can manage members on member boards.
- [ ] Cannot add or remove an ADMIN.
- [ ] Cannot open /admin/users.
- [ ] Requesting a non-member board directly returns not found.

## USER

- [ ] Sees only member boards.
- [ ] No New board, New Task, board settings, or member management controls.
- [ ] Can move cards and update status.
- [ ] Can edit description, priority, due date, labels, checklist, and attachments.
- [ ] Can assign and unassign only themselves.
- [ ] Cannot edit title or subtitle.
- [ ] Cannot delete tasks.
- [ ] Can comment, reply, attach, edit their own comment, delete their own comment, and resolve their own comment.
- [ ] Cannot edit or delete another user's comment.
- [ ] Cannot pin or assign a comment.
- [ ] No admin user-management route.

## Security checks

- [ ] Unauthenticated API request returns 401.
- [ ] Non-member board/task/comment/attachment request returns 404.
- [ ] Member request with insufficient action returns 403 with `{ code: "FORBIDDEN" }`.
- [ ] USER PATCH with title/boardId/assignees for others returns 403.
- [ ] USER create/delete task and create board return 403.
- [ ] PM cannot create/modify an Admin or open user management.
- [ ] Role change invalidates the old session and requires a fresh login.
- [ ] Deactivated user is rejected immediately.
- [ ] Board removal clears assignees and watchers for that board.
- [ ] Supabase RLS returns only boards the user belongs to.
- [ ] Storage signed URLs are denied outside board membership.

## Commands

```bash
pnpm --filter @repo/taskflow test:policy
pnpm --filter @repo/taskflow typecheck
pnpm --filter @repo/taskflow build
cd apps/taskflow-api && go test ./... && go vet ./...
```

The API migration is `apps/taskflow-api/supabase/migrations/202612050001_taskflow_rbac.sql`.
The rollback is `apps/taskflow-api/supabase/rollbacks/202612050001_taskflow_rbac_down.sql`.
