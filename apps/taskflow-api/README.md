# Taskflow API

One Go service that runs the HTTP API, notification consumer, and email consumer.
The queue, database, auth, and Realtime layer are Supabase.

## Local setup

1. Copy the environment file and fill in Supabase values:
   ```bash
   cp .env.example .env
   ```
2. Apply the migration from `supabase/migrations` after linking the project.
3. Run the API:
   ```bash
   go run ./cmd/server
   ```
   Or use the repo Docker setup from `infra/taskflow`.

## Endpoints

```text
GET    /healthz
GET    /readyz
GET    /api/me
GET    /api/tasks
POST   /api/tasks
PATCH  /api/tasks/{id}
DELETE /api/tasks/{id}
```

The API derives the JWKS URL from `SUPABASE_URL` and validates Supabase Auth
access tokens. `SUPABASE_JWT_SECRET` is an optional legacy HS256 fallback.

All `/api` endpoints require a Supabase access token in the
`Authorization: Bearer <token>` header.

## Queue flow

Creating or updating a task runs one Postgres transaction:

1. Write the task row.
2. `pgmq.send` to `notification_queue`.
3. `pgmq.send` to `email_queue`.
4. Commit.

The notification consumer inserts in-app notifications. The email consumer
records an idempotent `email_log` row and sends through Resend when
`RESEND_API_KEY` is set. Without a Resend key it logs the send and marks the
message as sent, which is useful for local development.

## Render

`render.yaml` defines one free Singapore web service. Apply the Supabase
migration first, then set the secret environment variables in the Render
dashboard. Render free spins down after inactivity; Supabase queues retain any
work and the process drains it after waking.

## RBAC

- Global roles: `ADMIN`, `PROJECT_MANAGER`, `USER`.
- Board access is membership-only after migration `202612050001_taskflow_rbac.sql`.
- `INITIAL_ADMIN_EMAIL` promotes an existing Supabase Auth account to active ADMIN on startup.
- Run the seed command explicitly when needed:

```bash
DATABASE_URL=... SEED_PASSWORD=... go run ./cmd/seed
```

The seed creates an admin, two project managers, three users, and three boards only when those accounts or boards do not already exist.

## Paginated user and member endpoints

The admin users table and member pickers are server-paged.

- `GET /api/users?page=1&pageSize=10&search=&role=&status=` returns `{ users, total, page, pageSize }`.
- `GET /api/members?page=1&pageSize=12&search=` returns active workspace members, `total`, and `activeAdminCount`.
- `GET /api/boards/{id}/members?page=1&pageSize=12&search=` returns paged board members.
- `GET /api/boards/{id}/member-candidates?page=1&pageSize=12&search=` returns active non-members; project managers do not receive Admin candidates.

All paged responses include `page`, `pageSize`, `total`, and `hasMore` where applicable.

## Developer tasks

Task types are `generic` (default) and `developer`.

Database fields:

- `tasks.task_type`, default `generic`
- `tasks.pull_request_url`, nullable absolute HTTP/HTTPS URL
- `checklist_items.commit_sha`, nullable 7 to 40 character hexadecimal SHA

Rules:

- Setting a developer checklist item commit SHA automatically completes that item.
- Clearing the SHA reopens the item.
- A developer checklist item cannot be completed without a commit SHA.
- A developer task cannot enter `in_review` or `done` while any checklist item lacks a commit SHA.
- A USER may edit the PR URL or commit SHA only when assigned to the task. ADMIN and PROJECT_MANAGER can edit any task they can access.
- Generic tasks reject PR URL and commit SHA writes.

Migration: `supabase/migrations/202612050002_taskflow_developer_tasks.sql`
Rollback: `supabase/rollbacks/202612050002_taskflow_developer_tasks_down.sql`
