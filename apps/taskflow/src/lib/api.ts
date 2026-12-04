import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

export const API_BASE_URL = (
  import.meta.env.VITE_API_URL?.trim() || "http://localhost:8080"
).replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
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
  dueAt: string | null;
  createdAt: string;
  updatedAt: string;
  checklist: ApiChecklistItem[] | null;
  labels: ApiLabel[] | null;
  assignees: ApiAssignee[] | null;
  commentsCount: number;
}

interface ApiComment {
  id: string;
  taskId: string;
  authorId: string;
  authorEmail: string;
  body: string;
  createdAt: string;
}

export interface BootstrapPayload {
  boards: ApiBoard[];
  tasks: ApiTask[];
  labels: ApiLabel[];
  user: { id: string; email: string };
}

let token: string | null = null;

export function setAuthSession(session: Session | null) {
  token = session?.access_token ?? null;
}

async function request<T>(path: string, options: { method?: string; body?: unknown } = {}) {
  if (!token) throw new ApiError("Your session has expired. Sign in again.", 401);

  let response: Response;
  try {
    response = await fetch(API_BASE_URL + path, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: "Bearer " + token,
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
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : `The Taskflow API returned HTTP ${response.status}.`;
    throw new ApiError(message, response.status);
  }

  return payload as T;
}

export const taskflowApi = {
  async bootstrap() {
    return request<BootstrapPayload>("/api/bootstrap");
  },
  async createBoard(input: {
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
  async updateBoard(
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
  async createTask(input: {
    boardId: string;
    title: string;
    subtitle?: string;
    description?: string;
    status: string;
    priority: string;
    dueAt?: string | null;
  }) {
    return request<{ task: ApiTask }>("/api/tasks", { method: "POST", body: input });
  },
  async updateTask(
    id: string,
    input: Partial<{
      boardId: string;
      title: string;
      subtitle: string;
      description: string;
      status: string;
      priority: string;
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
  async setTaskLabels(id: string, labelIds: string[]) {
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}/labels`, {
      method: "PATCH",
      body: { labelIds },
    });
  },
  async setTaskAssignees(id: string, userIds: string[]) {
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}/assignees`, {
      method: "PATCH",
      body: { userIds },
    });
  },
  async addChecklistItem(taskId: string, label: string) {
    return request<{ item: ApiChecklistItem }>(
      `/api/tasks/${encodeURIComponent(taskId)}/checklist`,
      {
        method: "POST",
        body: { label },
      },
    );
  },
  async updateChecklistItem(id: string, input: { label?: string; completed?: boolean }) {
    return request<{ item: ApiChecklistItem }>(`/api/checklist/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteChecklistItem(id: string) {
    await request<void>(`/api/checklist/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async reorderChecklist(taskId: string, ids: string[]) {
    return request<{ task: ApiTask }>(
      `/api/tasks/${encodeURIComponent(taskId)}/checklist/reorder`,
      {
        method: "POST",
        body: { ids },
      },
    );
  },
  async listComments(taskId: string) {
    return request<{ comments: ApiComment[] }>(`/api/tasks/${encodeURIComponent(taskId)}/comments`);
  },
  async createComment(taskId: string, body: string) {
    return request<{ comment: ApiComment }>(`/api/tasks/${encodeURIComponent(taskId)}/comments`, {
      method: "POST",
      body: { body },
    });
  },
};

export async function getAccessToken(): Promise<string | null> {
  const { data } = await supabase.auth.getSession();
  return data.session?.access_token ?? null;
}
