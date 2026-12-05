# Taskflow permission matrix

Single policy source: `apps/taskflow/src/permissions/policy.ts` and the mirrored Go policy at `apps/taskflow-api/internal/permissions/policy.go`.

## Roles

- **ADMIN**: global access to every board and user, plus user and role management.
- **PROJECT_MANAGER**: only boards they belong to. Creates boards, manages board membership, creates/edits/deletes tasks, edits board settings.
- **USER**: only boards they belong to. Updates whitelisted task fields, moves tasks, self-assigns, comments, and uploads attachments.

## Actions

| Action               | ADMIN | PROJECT_MANAGER             | USER                       |
| -------------------- | ----- | --------------------------- | -------------------------- |
| board:create         | yes   | yes                         | no                         |
| board:view           | all   | member                      | member                     |
| board:update         | yes   | member                      | no                         |
| board:delete         | yes   | member                      | no                         |
| board:members:manage | yes   | member, cannot manage ADMIN | no                         |
| column:manage        | yes   | member                      | no                         |
| task:create          | yes   | member                      | no                         |
| task:view            | yes   | member                      | member                     |
| task:update          | yes   | member                      | member, whitelisted fields |
| task:delete          | yes   | member                      | no                         |
| task:move            | yes   | member                      | member                     |
| task:assign:self     | yes   | member                      | member                     |
| task:assign:others   | yes   | member                      | no                         |
| comment:create       | yes   | member                      | member                     |
| comment:view         | yes   | member                      | member                     |
| comment:update:own   | yes   | member                      | author                     |
| comment:update:any   | yes   | member                      | no                         |
| comment:delete:own   | yes   | member                      | author                     |
| comment:delete:any   | yes   | member                      | no                         |
| comment:resolve:own  | yes   | member                      | author                     |
| comment:resolve:any  | yes   | member                      | no                         |
| comment:assign       | yes   | member                      | no                         |
| comment:pin          | yes   | member                      | no                         |
| user:manage          | yes   | no                          | no                         |
| audit:view           | yes   | no                          | no                         |

## USER task field whitelist

`status`, `description`, `priority`, `dueAt`, `labels`, `checklist`, `attachments`.

Title, subtitle, board, notify email, and other assignees are rejected for USER. Self-assignment is checked as a resulting-set change: only the current user's membership may be added or removed.

## Developer task fields

Developer tasks add a task-level pull request URL and one commit SHA per checklist item.

- USER may update `pullRequestUrl` and checklist `commitSha` only when the task is assigned to them.
- ADMIN and PROJECT_MANAGER may update developer fields on any task they can access.
- A developer checklist item cannot be completed without a commit SHA.
- Moving a developer task to In Review or Done requires a commit SHA on every checklist item.
- Generic tasks do not expose or accept pull request or commit fields.
- Commit SHAs are 7 to 40 hexadecimal characters.
- Pull request URLs are generic absolute HTTP or HTTPS URLs.
