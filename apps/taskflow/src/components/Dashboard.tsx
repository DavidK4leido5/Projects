import type { Session, SupabaseClient } from "@supabase/supabase-js";
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CircleDashed,
  Database,
  MousePointerClick,
  Plus,
  Radio,
  RefreshCw,
  Timer,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { errorMessage, taskflowApi } from "../lib/api";
import { formatDateHeading, formatDueDate } from "../lib/format";
import type { AppNotification, ConnectionStatus, Task, TaskInput, TaskStatus } from "../lib/types";
import { Board } from "./Board";
import { ConfirmDialog } from "./ConfirmDialog";
import { ConnectionNote } from "./ConnectionStatus";
import { Header } from "./Header";
import { TaskDialog } from "./TaskDialog";

interface DashboardProps {
  client: SupabaseClient;
  session: Session;
  onSignOut: () => Promise<void>;
}

const NOTIFICATION_BATCH = 40;
const REFETCH_DEBOUNCE_MS = 250;

function isMissingUserColumn(message: string): boolean {
  return /user_id/i.test(message);
}

export function Dashboard({ client, session, onSignOut }: DashboardProps) {
  const token = session.access_token;
  const userId = session.user.id;
  const userEmail = session.user.email ?? "Signed-in user";

  const [tasks, setTasks] = useState<Task[]>([]);
  const [tasksLoading, setTasksLoading] = useState(true);
  const [tasksError, setTasksError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);

  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [notificationsLoading, setNotificationsLoading] = useState(true);
  const [notificationsError, setNotificationsError] = useState<string | null>(null);
  const [markingRead, setMarkingRead] = useState(false);

  const [connection, setConnection] = useState<ConnectionStatus>("connecting");

  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const [taskToDelete, setTaskToDelete] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const [signingOut, setSigningOut] = useState(false);

  const tasksLoadedRef = useRef(false);
  const notificationsLoadedRef = useRef(false);

  const loadTasks = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? tasksLoadedRef.current;

      try {
        const nextTasks = await taskflowApi.listTasks(token);
        setTasks(nextTasks);
        setTasksError(null);
        tasksLoadedRef.current = true;
      } catch (error) {
        setTasksError(errorMessage(error));
      } finally {
        if (!silent) {
          setTasksLoading(false);
        }
      }
    },
    [token],
  );

  const loadNotifications = useCallback(
    async (options?: { silent?: boolean }) => {
      const silent = options?.silent ?? notificationsLoadedRef.current;

      try {
        let result = await client
          .schema("taskflow")
          .from("notifications")
          .select("*")
          .eq("user_id", userId)
          .order("created_at", { ascending: false })
          .limit(NOTIFICATION_BATCH);

        if (result.error && isMissingUserColumn(result.error.message)) {
          // The server may scope rows with RLS alone. Keep the panel working if the
          // column is named differently or omitted.
          result = await client
            .schema("taskflow")
            .from("notifications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(NOTIFICATION_BATCH);
        }

        if (result.error) {
          throw new Error(result.error.message);
        }

        setNotifications((result.data ?? []) as AppNotification[]);
        setNotificationsError(null);
        notificationsLoadedRef.current = true;
      } catch (error) {
        setNotificationsError(errorMessage(error));
      } finally {
        if (!silent) {
          setNotificationsLoading(false);
        }
      }
    },
    [client, userId],
  );

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadTasks();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadTasks]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadNotifications();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [loadNotifications]);

  const loadTasksRef = useRef(loadTasks);
  const loadNotificationsRef = useRef(loadNotifications);

  useEffect(() => {
    loadTasksRef.current = loadTasks;
  }, [loadTasks]);

  useEffect(() => {
    loadNotificationsRef.current = loadNotifications;
  }, [loadNotifications]);

  useEffect(() => {
    let tasksTimer: number | undefined;
    let notificationsTimer: number | undefined;

    const channel = client
      .channel(`taskflow-dashboard-${userId}`)
      .on("postgres_changes", { event: "*", schema: "taskflow", table: "tasks" }, () => {
        window.clearTimeout(tasksTimer);
        tasksTimer = window.setTimeout(() => {
          void loadTasksRef.current({ silent: true });
        }, REFETCH_DEBOUNCE_MS);
      })
      .on("postgres_changes", { event: "*", schema: "taskflow", table: "notifications" }, () => {
        window.clearTimeout(notificationsTimer);
        notificationsTimer = window.setTimeout(() => {
          void loadNotificationsRef.current({ silent: true });
        }, REFETCH_DEBOUNCE_MS);
      })
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          setConnection("live");
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
          setConnection("offline");
        } else {
          setConnection("connecting");
        }
      });

    return () => {
      window.clearTimeout(tasksTimer);
      window.clearTimeout(notificationsTimer);
      void client.removeChannel(channel);
    };
  }, [client, userId]);

  const counts = useMemo(() => {
    const next: Record<TaskStatus, number> = { todo: 0, in_progress: 0, done: 0 };

    for (const task of tasks) {
      next[task.status] += 1;
    }

    return next;
  }, [tasks]);

  const overdueCount = useMemo(
    () =>
      tasks.reduce((total, task) => {
        if (task.status === "done" || !task.dueAt) {
          return total;
        }

        return formatDueDate(task.dueAt)?.overdue ? total + 1 : total;
      }, 0),
    [tasks],
  );

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read_at).length,
    [notifications],
  );

  const handleCreate = useCallback(
    async (input: TaskInput) => {
      setCreating(true);
      setCreateError(null);

      try {
        const created = await taskflowApi.createTask(token, input);
        setTasks((current) => [created, ...current]);
        setCreateOpen(false);
      } catch (error) {
        setCreateError(errorMessage(error));
      } finally {
        setCreating(false);
      }
    },
    [token],
  );

  const handleMove = useCallback(
    async (task: Task, status: TaskStatus) => {
      if (task.status === status) {
        return;
      }

      setBusyTaskId(task.id);
      setActionError(null);

      try {
        const updated = await taskflowApi.updateTask(token, task.id, { status });
        setTasks((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      } catch (error) {
        setActionError(errorMessage(error));
      } finally {
        setBusyTaskId(null);
      }
    },
    [token],
  );

  const handleDelete = useCallback(async () => {
    if (!taskToDelete) {
      return;
    }

    setDeleting(true);
    setDeleteError(null);

    try {
      await taskflowApi.deleteTask(token, taskToDelete.id);
      setTasks((current) => current.filter((task) => task.id !== taskToDelete.id));
      setTaskToDelete(null);
    } catch (error) {
      setDeleteError(errorMessage(error));
    } finally {
      setDeleting(false);
    }
  }, [token, taskToDelete]);

  const handleSignOut = useCallback(async () => {
    setSigningOut(true);
    setActionError(null);

    try {
      await onSignOut();
    } catch (error) {
      setActionError(errorMessage(error));
      setSigningOut(false);
    }
  }, [onSignOut]);

  const markAllRead = useCallback(async () => {
    if (markingRead || unreadCount === 0) {
      return;
    }

    setMarkingRead(true);
    setNotificationsError(null);
    const readAt = new Date().toISOString();

    try {
      let result = await client
        .schema("taskflow")
        .from("notifications")
        .update({ read_at: readAt })
        .eq("user_id", userId)
        .is("read_at", null);

      if (result.error && isMissingUserColumn(result.error.message)) {
        result = await client
          .schema("taskflow")
          .from("notifications")
          .update({ read_at: readAt })
          .is("read_at", null);
      }

      if (result.error) {
        throw new Error(result.error.message);
      }

      setNotifications((current) =>
        current.map((notification) =>
          notification.read_at ? notification : { ...notification, read_at: readAt },
        ),
      );
    } catch (error) {
      setNotificationsError(errorMessage(error));
    } finally {
      setMarkingRead(false);
    }
  }, [client, markingRead, unreadCount, userId]);

  const taskSummary =
    tasks.length === 0
      ? "No tasks yet. Add the first one and watch it travel."
      : `${tasks.length} ${tasks.length === 1 ? "task" : "tasks"} in the flow` +
        (overdueCount > 0 ? ` · ${overdueCount} overdue` : "");

  return (
    <div className="app">
      <a className="skip-link" href="#main-content">
        Skip to the board
      </a>

      <Header
        email={userEmail}
        connection={connection}
        notifications={notifications}
        notificationsLoading={notificationsLoading}
        notificationsError={notificationsError}
        unreadCount={unreadCount}
        markingRead={markingRead}
        signingOut={signingOut}
        onMarkAllRead={() => void markAllRead()}
        onRetryNotifications={() => void loadNotifications({ silent: false })}
        onSignOut={() => void handleSignOut()}
      />

      <main className="shell app-main" id="main-content" tabIndex={-1}>
        <section className="intro" aria-labelledby="page-title">
          <div className="intro__copy">
            <p className="eyebrow">
              {formatDateHeading()} <span aria-hidden="true">·</span> Event-driven board
            </p>
            <h1 id="page-title">A calm view of work in motion.</h1>
            <p className="intro__lede">
              Write once and the board keeps itself current. The Go API stores the task, Postgres
              emits the change, and Supabase Realtime pushes it back to this page.
            </p>
          </div>

          <div className="stats" role="group" aria-label="Task counts by status">
            <div className="stat" data-status="todo">
              <span className="stat__icon" aria-hidden="true">
                <CircleDashed size={16} />
              </span>
              <span className="stat__count">{counts.todo}</span>
              <span className="stat__label">To do</span>
            </div>
            <div className="stat" data-status="in_progress">
              <span className="stat__icon" aria-hidden="true">
                <Timer size={16} />
              </span>
              <span className="stat__count">{counts.in_progress}</span>
              <span className="stat__label">In progress</span>
            </div>
            <div className="stat" data-status="done">
              <span className="stat__icon" aria-hidden="true">
                <CheckCircle2 size={16} />
              </span>
              <span className="stat__count">{counts.done}</span>
              <span className="stat__label">Done</span>
            </div>
          </div>
        </section>

        <EventFlow connection={connection} />

        <section className="board-section" aria-labelledby="board-title">
          <div className="board-head">
            <div>
              <p className="eyebrow">Your board</p>
              <h2 id="board-title">Every task, one calm view</h2>
              <p className="board-head__meta">{taskSummary}</p>
            </div>
            <div className="board-head__actions">
              <button
                type="button"
                className="btn"
                onClick={() => void loadTasks()}
                disabled={tasksLoading}
              >
                <RefreshCw
                  size={15}
                  className={tasksLoading ? "spin" : undefined}
                  aria-hidden="true"
                />
                Refresh
              </button>
              <button
                type="button"
                className="btn btn--primary"
                onClick={() => {
                  setCreateError(null);
                  setCreateOpen(true);
                }}
              >
                <Plus size={16} aria-hidden="true" />
                New task
              </button>
            </div>
          </div>

          {tasksError ? (
            <div className="banner banner--error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <div className="banner__body">
                <strong>Could not load tasks.</strong> {tasksError}
              </div>
              <button type="button" className="btn btn--sm" onClick={() => void loadTasks()}>
                Retry
              </button>
            </div>
          ) : null}

          {actionError ? (
            <div className="banner banner--error" role="alert">
              <AlertTriangle size={16} aria-hidden="true" />
              <div className="banner__body">{actionError}</div>
              <button
                type="button"
                className="icon-btn icon-btn--sm"
                onClick={() => setActionError(null)}
                aria-label="Dismiss error"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>
          ) : null}

          <Board
            tasks={tasks}
            loading={tasksLoading}
            busyTaskId={busyTaskId}
            onMove={(task, status) => void handleMove(task, status)}
            onDelete={(task) => {
              setDeleteError(null);
              setTaskToDelete(task);
            }}
          />
        </section>
      </main>

      <TaskDialog
        open={createOpen}
        submitting={creating}
        error={createError}
        onClose={() => {
          if (!creating) {
            setCreateOpen(false);
            setCreateError(null);
          }
        }}
        onSubmit={(input) => void handleCreate(input)}
      />

      <ConfirmDialog
        open={taskToDelete !== null}
        title="Delete this task?"
        description={
          taskToDelete ? (
            <>
              <strong>{taskToDelete.title}</strong> will be removed from the board for everyone.
              Notifications already sent stay in the event log.
            </>
          ) : null
        }
        confirmLabel="Delete task"
        pending={deleting}
        error={deleteError}
        onCancel={() => {
          if (!deleting) {
            setTaskToDelete(null);
            setDeleteError(null);
          }
        }}
        onConfirm={() => void handleDelete()}
      />
    </div>
  );
}

function EventFlow({ connection }: { connection: ConnectionStatus }) {
  return (
    <section className="event-flow" aria-labelledby="event-flow-title">
      <div className="event-flow__head">
        <p className="eyebrow" id="event-flow-title">
          Live event flow
        </p>
        <ConnectionNote status={connection} />
      </div>

      <div className="event-flow__steps">
        <span className="flow-step">
          <span className="flow-step__icon" aria-hidden="true">
            <MousePointerClick size={15} />
          </span>
          <span className="flow-step__text">
            <strong>You write</strong>
            <small>create · update · delete</small>
          </span>
        </span>
        <span className="flow-arrow" aria-hidden="true">
          →
        </span>
        <span className="flow-step">
          <span className="flow-step__icon" aria-hidden="true">
            <Database size={15} />
          </span>
          <span className="flow-step__text">
            <strong>Go API + Postgres</strong>
            <small>taskflow.tasks commit</small>
          </span>
        </span>
        <span className="flow-arrow" aria-hidden="true">
          →
        </span>
        <span className="flow-step">
          <span className="flow-step__icon" aria-hidden="true">
            <Radio size={15} />
          </span>
          <span className="flow-step__text">
            <strong>Realtime broadcast</strong>
            <small>schema taskflow</small>
          </span>
        </span>
        <span className="flow-arrow" aria-hidden="true">
          →
        </span>
        <span className="flow-step">
          <span className="flow-step__icon" aria-hidden="true">
            <BellRing size={15} />
          </span>
          <span className="flow-step__text">
            <strong>Board + bell refresh</strong>
            <small>no page reload</small>
          </span>
        </span>
      </div>
    </section>
  );
}
