import type { Role } from "@/permissions/policy";
import type { Profile } from "@/types/collab";
import type { TaskType } from "@/types/task";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() || "http://localhost:8080"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

interface ApiBoard {
  id: string;
  name: string;
  description: string;
  kind: "personal" | "team" | "project";
  tint: string;
  icon: string;
  pinned: boolean;
  archived: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  role?: Role;
  memberCount?: number;
}

interface ApiLabel {
  id: string;
  name: string;
  tone: string;
}

interface ApiChecklistItem {
  id: string;
  taskId: string;
  label: string;
  completed: boolean;
  position: number;
  commitSha: string | null;
}

interface ApiAssignee {
  userId: string;
  email: string;
}

export interface ApiTask {
  id: string;
  boardId: string;
  title: string;
  subtitle: string;
  description: string;
  status: "backlog" | "todo" | "in_progress" | "in_review" | "done";
  priority: "low" | "medium" | "high" | "urgent";
  taskType: TaskType;
  pullRequestUrl: string | null;
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  checklist: ApiChecklistItem[] | null;
  labels: ApiLabel[] | null;
  assignees: ApiAssignee[] | null;
  commentsCount: number;
  attachmentsCount: number;
}

export interface BootstrapPayload {
  boards: ApiBoard[];
  tasks: ApiTask[];
  labels: ApiLabel[];
  user: Profile;
  members?: Profile[];
}

/**
 * Transport credential cache. The session store is the single writer: it pushes
 * the current Supabase access token here on every auth transition, and
 * resetClientState clears it. Hooks must never set the token themselves.
 */
let accessToken: string | null = null;

/** Called by the session store only. */
export function setAccessToken(token: string | null): void {
  accessToken = token;
}

/** Called by resetClientState only. */
export function clearAccessToken(): void {
  accessToken = null;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
) {
  return request<T>(path, options);
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  if (!accessToken) throw new ApiError("Your session has expired. Sign in again.", 401);

  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + accessToken,
      },
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("Could not reach the Taskflow API. Check that the service is running.", 0);
  }

  if (response.status === 204) return undefined as T;

  const raw = await response.text();
  let payload: unknown;
  try {
    payload = raw ? JSON.parse(raw) : null;
  } catch {
    payload = raw;
  }

  if (!response.ok) {
    const body =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    const message =
      body && typeof body.message === "string"
        ? body.message
        : body && typeof body.error === "string"
          ? body.error
          : `The Taskflow API returned HTTP ${response.status}.`;
    const code = body && typeof body.code === "string" ? body.code : undefined;
    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}

export const taskflowApi = {
  bootstrap() {
    return request<BootstrapPayload>("/api/bootstrap");
  },
  createBoard(input: {
    name: string;
    description?: string;
    kind: string;
    tint: string;
    icon: string;
    pinned?: boolean;
    archived?: boolean;
  }) {
    return request<{ board: ApiBoard }>("/api/boards", { method: "POST", body: input });
  },
  updateBoard(
    id: string,
    input: Partial<{
      name: string;
      description: string;
      kind: string;
      tint: string;
      icon: string;
      pinned: boolean;
      archived: boolean;
    }>,
  ) {
    return request<{ board: ApiBoard }>(`/api/boards/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteBoard(id: string) {
    await request<void>(`/api/boards/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  createTask(input: {
    boardId: string;
    title: string;
    subtitle?: string;
    description?: string;
    status: string;
    priority: string;
    taskType: TaskType;
    pullRequestUrl?: string;
    dueAt?: string | null;
  }) {
    return request<{ task: ApiTask }>("/api/tasks", { method: "POST", body: input });
  },
  updateTask(
    id: string,
    input: Partial<{
      boardId: string;
      title: string;
      subtitle: string;
      description: string;
      status: string;
      priority: string;
      taskType: TaskType;
      pullRequestUrl: string | null;
      dueAt: string | null;
    }>,
  ) {
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteTask(id: string) {
    await request<void>(`/api/tasks/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  setTaskLabels(id: string, labelIds: string[]) {
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}/labels`, {
      method: "PATCH",
      body: { labelIds },
    });
  },
  setTaskAssignees(id: string, userIds: string[]) {
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}/assignees`, {
      method: "PATCH",
      body: { userIds },
    });
  },
  addChecklistItem(taskId: string, label: string) {
    return request<{ item: ApiChecklistItem }>(
      `/api/tasks/${encodeURIComponent(taskId)}/checklist`,
      {
        method: "POST",
        body: { label },
      },
    );
  },
  updateChecklistItem(
    id: string,
    input: { label?: string; completed?: boolean; commitSha?: string },
  ) {
    return request<{ item: ApiChecklistItem }>(`/api/checklist/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteChecklistItem(id: string) {
    await request<void>(`/api/checklist/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  reorderChecklist(taskId: string, ids: string[]) {
    return request<{ task: ApiTask }>(
      `/api/tasks/${encodeURIComponent(taskId)}/checklist/reorder`,
      {
        method: "POST",
        body: { ids },
      },
    );
  },
};
