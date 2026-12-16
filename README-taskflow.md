# Taskflow

Event-driven task management showcase inside the Projects monorepo.

The `apps/taskflow` frontend is a React + Vite multi-board Kanban UI connected to the Go API and Supabase Auth. Boards, tasks, checklists, labels, assignees, and comments are persisted through the API. The queue, Realtime, and scheduled reminder sections below describe the backend behavior.

## Shape

```text
apps/taskflow            React + Vite frontend
apps/taskflow-api        Go API, notification consumer, email consumer
infra/taskflow           Docker Compose development stack
supabase migration       schema, queues, RLS, Realtime
```

Supabase handles Postgres, Auth, Realtime, and Queues (PGMQ). The Go process
uses one connection pool and one binary, but the HTTP API and the consumers
are separate packages and goroutines. That is the free Render deployment
shape. A daily worker loop sends the combined task digest; no due-reminder
cron job is used.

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

If the hosted project has not enabled the modules yet, enable Queues/PGMQ in
the Supabase dashboard under Integrations before pushing. If the CLI
cannot run interactively, the same migration can be pasted into the Supabase
SQL Editor. It is written to be safe to run again. The migration
creates the queues, Realtime publication, RLS policies, and the
legacy `taskflow-due-reminders` cron job is removed so reminders come only from
the daily digest.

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
EMAIL_PROVIDER           auto | log | brevo | resend (auto prefers Brevo)
BREVO_API_KEY            Brevo transactional API key; works on Render Free
RESEND_API_KEY           optional Resend API key, requires a verified domain
EMAIL_FROM               verified sender address, for example a Gmail address in Brevo
EMAIL_REPLY_TO           optional Reply-To address
NOTIFICATION_BATCH_WINDOW        quiet window before a task batch flushes (30s)
NOTIFICATION_FLUSH_INTERVAL      flush loop tick (5s)
NOTIFICATION_BATCH_MAX_EVENTS    event cap per batch (25)
NOTIFICATION_BATCH_MAX_AGE       maximum batch age (5m)
NOTIFICATION_EMAIL_ENABLED       send batch email in addition to inbox rows (true)
APP_TIMEZONE                     local timezone for due dates and the daily digest (Asia/Manila)
DAILY_DIGEST_ENABLED             send one combined daily digest per active user (true)
DAILY_DIGEST_HOUR                local hour for the daily digest, 0-23 (8)
```

The API validates Supabase Auth access tokens through the project JWKS derived
from `SUPABASE_URL`. New Supabase projects use asymmetric signing keys, so the
legacy `SUPABASE_JWT_SECRET` is only an optional HS256 fallback.

Frontend:

```text
VITE_SUPABASE_URL
VITE_SUPABASE_ANON_KEY
VITE_API_URL
```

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

Email is logged and marked `sent` with `provider_id=log` when no email
provider key is configured, which is intentional for local work. Set
`BREVO_API_KEY` for the free HTTPS provider. `EMAIL_PROVIDER` can also be
`resend`, but Resend requires a verified domain.

### Email delivery with Brevo

Brevo's free plan can send from a verified Gmail address and works from Render
Free because its API is HTTPS on port 443.

1. Create a free Brevo account and verify the account email.
2. In Brevo, open Settings > Senders, Domains, IPs > Senders, add the Gmail
   address as a sender, and enter the 6-digit code Brevo emails to it.
3. In Brevo, open Settings > SMTP & API > API Keys and create a v3 API key.
4. Set these values in `apps/taskflow-api/.env`:

```text
EMAIL_PROVIDER=brevo
BREVO_API_KEY=your-v3-api-key
EMAIL_FROM=Taskflow <your-verified-sender@gmail.com>
EMAIL_REPLY_TO=your-reply-address@gmail.com
```

5. Restart the API and trigger a task batch. Successful sends appear in
   `taskflow.email_log` with `status = sent` and a Brevo message id. With no
   API key, email is logged with `provider_id = log` and nothing leaves the
   machine.

Brevo's free plan has daily and monthly limits and is suitable for a demo, not
for production-scale transactional mail. Move to a verified domain and a paid
tier when the app grows.

## What happens when a task changes

```text
PATCH /api/tasks/:id
  -> transaction: update task + insert taskflow.notification_events
  -> commit
  -> notification flush loop groups pending events per task
  -> one notification row per recipient + one email job per recipient
  -> email worker records email_log and sends through Brevo or Resend if configured
  -> Supabase Realtime pushes the new notification row to the browser
```

The task write and its notification event share one transaction, so a crash
after commit cannot drop the event. The flush loop waits for the task to be
quiet (`NOTIFICATION_BATCH_WINDOW`, 30s by default), or flushes early at
`NOTIFICATION_BATCH_MAX_EVENTS` (25) or `NOTIFICATION_BATCH_MAX_AGE` (5m).
A burst of edits therefore becomes one notification and one email per
recipient, with no duplicate rows on retry. The batch id plus the unique
`(batch_id, user_id)` and `(batch_id, to_email)` indexes make both paths
idempotent.

Due dates are day-only (`YYYY-MM-DD`) and stored as Postgres `date`, so a task
is never due at a specific time. The worker runs one combined daily digest per
active user at `DAILY_DIGEST_HOUR` in `APP_TIMEZONE` (8:00 AM Asia/Manila by
default), with a short catch-up window if a deploy misses the exact hour. The
digest sends one in-app notification and one email covering:

- tasks due today, tomorrow, or overdue, for assignees (or the creator when a
  task has no assignees);
- task updates from the user's notifications in the last 24 hours.

Digests with nothing to report are skipped. The `daily_digests` primary key on
`(user_id, digest_date)` ensures at-most-once delivery per user per local day.
The removed `taskflow-due-reminders` cron and legacy `task.due_soon` queue
messages are no longer processed; old queued messages are acknowledged and
discarded. Task activity uses the batch pipeline above.

## Board invitations

Adding a member to a board notifies them immediately instead of waiting for
the 30s task batch:

```text
POST /api/boards/:id/members   or   PUT /api/users/:id/boards
  -> transaction: insert new board_members rows (ON CONFLICT DO NOTHING)
  -> same transaction: one direct notification row per newly added board
     (task_id null, board_id set, kind board.member_added,
      kinds {board, assigned}, payload.href /boards/:id)
  -> same transaction: one email_queue job per new board (task id absent)
  -> commit
```

Only genuinely new memberships notify. A repeated add, a self-add, an inactive
or non-workspace user, and personal boards produce no invitation. The email
subject is `You were added to <Board>` and the body links
`APP_URL/boards/<id>`; it uses the same `notification.batch` envelope and
`email_log` idempotency as task batches.

## Notifications and inbox

Recipients are resolved when the batch flushes, from current board data:

- assignees get assignment, task field, checklist, label, attachment, and
  comment notifications,
- watchers get new-comment notifications,
- mentioned users and the parent comment author get direct-address
  notifications,
- board project managers get task activity for their boards, never comments,
- the actor is never notified of their own actions, and inactive users,
  removed board members, and removed assignees are skipped. Assignee changes
  fold per user so the latest assignment in a batch wins: removed then re-added
  still notifies, removed last does not.

The inbox is a pure Supabase PostgREST + Realtime surface: RLS allows users to
select and mark their own rows read, and a column grant allows updating only
`read_at`. The Go API never lists notifications for the browser.

Board invitations are direct writes, not batches, so they do not wait for the
quiet window below.

Batch-related API environment variables:

```text
NOTIFICATION_BATCH_WINDOW        quiet window before a task batch flushes (30s)
NOTIFICATION_FLUSH_INTERVAL      flush loop tick (5s)
NOTIFICATION_BATCH_MAX_EVENTS    event cap per batch (25)
NOTIFICATION_BATCH_MAX_AGE       maximum batch age (5m)
NOTIFICATION_EMAIL_ENABLED       send batch email in addition to inbox rows (true)
APP_TIMEZONE                     local timezone for due dates and the daily digest (Asia/Manila)
DAILY_DIGEST_ENABLED             send one combined daily digest per active user (true)
DAILY_DIGEST_HOUR                local hour for the daily digest, 0-23 (8)
```

## Free deployment

### CI/CD

Production deploys are driven by GitHub. Do not run manual Render or Vercel
deploys from a developer machine for normal changes.

- Push to `master` runs `.github/workflows/ci.yml`.
- The workflow's `verify` job must pass lint, typecheck, formatting, tests, and
  builds before any deploy runs.
- The `deploy-api` job then triggers the Render deploy hook for the exact
  pushed commit using the `RENDER_DEPLOY_HOOK_URL` repository secret.
- Vercel's `taskflow` project deploys `master` through its Git integration.
- Keep Render's own Auto-Deploy **Off** so the CI hook is the only API deploy
  trigger. A failing CI run blocks the Render deployment.

One Render free Singapore web service runs the Go binary from the root
`render.yaml` blueprint. Vercel hosts the Vite frontend. Supabase Free hosts
the database, queues, auth, and realtime. Render spins down after inactivity,
so the queue holds work until the process wakes.

Render Free blocks outbound SMTP ports 25, 465, and 587. Do not try Gmail SMTP
from the free service. The Brevo provider uses its HTTPS API on port 443, so
batched notification email works on the free plan. A free Brevo account can
send from a verified Gmail address without owning a domain; verify the sender
in the Brevo dashboard before enabling it.

```text
Render free web service:  apps/taskflow-api
Vercel static frontend:   apps/taskflow
Supabase project:         task-management-event-driven
```

Render environment: `DATABASE_URL`, `SUPABASE_URL`, `CORS_ORIGINS`,
`APP_URL`, `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`, `EMAIL_FROM`,
`EMAIL_REPLY_TO` (optional), the optional `NOTIFICATION_*` batch settings, and
the optional `APP_TIMEZONE`, `DAILY_DIGEST_ENABLED`, and `DAILY_DIGEST_HOUR`
settings. Resend keys are optional and need a verified domain. Do not set
`PORT`; Render provides it.

Render Free routes outbound traffic through shared IP ranges. If Brevo's IP
restriction is enabled, add the service's outbound ranges from the Render
dashboard if Brevo accepts CIDR entries, or disable the restriction. A list
containing only a local IP will make Render sends fail with 401.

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
