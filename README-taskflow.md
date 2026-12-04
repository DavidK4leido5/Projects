# Taskflow

Event-driven task management showcase inside the Projects monorepo.

The current `apps/taskflow` frontend is a React + Vite multi-board Kanban UI running on mock data. It does not call the API or Supabase yet. The backend, Supabase, queue, and deployment sections below describe the existing Go service that the UI can be wired to later.

## Shape

```text
apps/taskflow            React + Vite frontend
apps/taskflow-api        Go API, notification consumer, email consumer
infra/taskflow           Docker Compose development stack
supabase migration       schema, queues, RLS, Realtime, Cron
```

Supabase handles Postgres, Auth, Realtime, and Queues (PGMQ). Supabase Cron
enqueues due-task reminders. The Go process uses one connection pool and one
binary, but the HTTP API and the two consumers are separate packages and
goroutines. That is the free Render deployment shape.

## Supabase setup

The CLI is not installed globally on this machine. Use it through pnpm:

```bash
pnpm dlx supabase logout
pnpm dlx supabase login
pnpm dlx supabase link --project-ref <project-ref>
pnpm dlx supabase db push
```

`supabase login` opens a browser. Do not paste an access token into chat.
The project is `task-management-event-driven` in `ap-southeast-1` (ref
`pjtrepzqnhdqzepmnlim`).

If the hosted project has not enabled the modules yet, enable Queues/PGMQ and
Cron in the Supabase dashboard under Integrations before pushing. If the CLI
cannot run interactively, the same migration can be pasted into the Supabase
SQL Editor. It is written to be safe to run again. The migration
creates the queues, Realtime publication, RLS policies, and the
`taskflow-due-reminders` cron job.

The migration also exposes the `taskflow` schema through PostgREST so the
browser can read notifications directly. If that statement is rejected, add
`taskflow` to the exposed schemas in the dashboard (Project Settings -> API).

## Environment

```bash
cp apps/taskflow-api/.env.example apps/taskflow-api/.env
```

API:

```text
DATABASE_URL             Supabase pooler URL, port 6543
SUPABASE_URL             https://<project-ref>.supabase.co
CORS_ORIGINS             http://localhost:5173, plus the Vercel URL
APP_URL                  http://localhost:5173
RUN_WORKERS              true
RESEND_API_KEY           optional; blank logs email instead
EMAIL_FROM               verified Resend sender
```

The API validates Supabase Auth access tokens through the project JWKS derived
from `SUPABASE_URL`. New Supabase projects use asymmetric signing keys, so the
legacy `SUPABASE_JWT_SECRET` is only an optional HS256 fallback.

The current Taskflow UI needs no environment variables. When it is connected to the Go API, add the API URL and Supabase settings to the frontend then.

## Run

```bash
docker compose -f infra/taskflow/docker-compose.yml up --build
```

Frontend: http://localhost:5173  
API: http://localhost:8080/healthz

Or run pieces directly:

```bash
pnpm --filter @repo/taskflow-api dev
pnpm --filter @repo/taskflow dev
```

Email is logged and marked `sent` with `provider_id=log` when
`RESEND_API_KEY` is empty. That is intentional for local work.

## What happens when a task is created

```text
POST /api/tasks
  -> transaction: insert task + pgmq.send(notification_queue) + pgmq.send(email_queue)
  -> commit
  -> notification worker inserts an in-app notification
  -> email worker records email_log and sends through Resend if configured
  -> Supabase Realtime pushes task and notification changes to the browser
```

The task row and both queue messages share one transaction. A crash after
commit therefore cannot drop the event. Consumers use PGMQ visibility timeouts,
and notification/email rows are idempotent by event ID.

Supabase Cron runs every minute and enqueues `task.due_soon` for tasks due
within the next hour and not already reminded. Changing a task's due date
clears `reminder_sent_at` so it can be reminded again.

## Free deployment

One Render free Singapore web service runs the Go binary from the root
`render.yaml` blueprint. Vercel hosts the Vite frontend. Supabase Free hosts
the database, queues, auth, and realtime. Render spins down after inactivity,
so the queue holds work until the process wakes.

```text
Render free web service:  apps/taskflow-api
Vercel static frontend:   apps/taskflow
Supabase project:         task-management-event-driven
```

Render environment: `DATABASE_URL`, `SUPABASE_URL`, `CORS_ORIGINS`,
`APP_URL`, `RESEND_API_KEY` (optional), `EMAIL_FROM`. Do not set
`PORT`; Render provides it.

Vercel: set the project root directory to `apps/taskflow`, framework Vite,
and add the three `VITE_` variables. Set the Supabase Auth site URL and
redirect URL to the Vercel domain. After Vercel gives you the domain, set it in
`CORS_ORIGINS` on Render and redeploy the API.

## Checks

```bash
pnpm --filter @repo/taskflow-api test
pnpm --filter @repo/taskflow-api build
pnpm --filter @repo/taskflow build
pnpm lint
pnpm typecheck
```
