export type TaskStatus = "todo" | "in_progress" | "done";

export type TaskPriority = "low" | "medium" | "high";

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueAt: string | null;
  notifyEmail: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TaskInput {
  title: string;
  description?: string;
  status?: TaskStatus;
  priority?: TaskPriority;
  dueAt?: string | null;
  notifyEmail?: string | null;
}

export type TaskUpdate = Partial<TaskInput>;

/**
 * A row from taskflow.notifications. The server owns the exact shape; the UI
 * tolerates title/body/message variants so a schema rename cannot blank the
 * notification panel.
 */
export interface AppNotification {
  id: string;
  created_at: string;
  read_at: string | null;
  title?: string | null;
  body?: string | null;
  message?: string | null;
  task_id?: string | null;
  user_id?: string | null;
}

export type ConnectionStatus = "connecting" | "live" | "offline";
