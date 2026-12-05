import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { supabaseApi } from "./supabase-api";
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
  user: Profile;
  members?: Profile[];
}

let token: string | null = null;
let signingOut = false;
let backend: "rest" | "supabase" =
  import.meta.env.VITE_DATA_MODE === "supabase" ? "supabase" : "rest";

function shouldFallback(error: unknown): boolean {
  return (
    error instanceof ApiError && (error.status === 404 || error.status === 0 || error.status >= 500)
  );
}

export function setAuthSession(session: Session | null) {
  token = session?.access_token ?? null;
}

export async function apiRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
) {
  return request<T>(path, options);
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
    const body =
      payload && typeof payload === "object" ? (payload as Record<string, unknown>) : null;
    const message =
      body && typeof body.message === "string"
        ? body.message
        : body && typeof body.error === "string"
          ? body.error
          : `The Taskflow API returned HTTP ${response.status}.`;
    const code = body && typeof body.code === "string" ? body.code : undefined;

    if (response.status === 401 && !signingOut) {
      signingOut = true;
      void supabase.auth.signOut().finally(() => {
        signingOut = false;
      });
    }

    throw new ApiError(message, response.status, code);
  }

  return payload as T;
}

export const taskflowApi = {
  async bootstrap() {
    if (backend === "supabase") return supabaseApi.bootstrap();
    try {
      return await request<BootstrapPayload>("/api/bootstrap");
    } catch (error) {
      if (!shouldFallback(error)) throw error;
      backend = "supabase";
      return supabaseApi.bootstrap();
    }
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
    if (backend === "supabase") return supabaseApi.createBoard(input);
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
    if (backend === "supabase") return supabaseApi.updateBoard(id, input);
    return request<{ board: ApiBoard }>(`/api/boards/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteBoard(id: string) {
    if (backend === "supabase") return supabaseApi.deleteBoard(id);
    await request<void>(`/api/boards/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async createTask(input: {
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
    if (backend === "supabase") return supabaseApi.createTask(input);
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
      taskType: TaskType;
      pullRequestUrl: string | null;
      dueAt: string | null;
    }>,
  ) {
    if (backend === "supabase") return supabaseApi.updateTask(id, input);
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteTask(id: string) {
    if (backend === "supabase") return supabaseApi.deleteTask(id);
    await request<void>(`/api/tasks/${encodeURIComponent(id)}`, { method: "DELETE" });
  },
  async setTaskLabels(id: string, labelIds: string[]) {
    if (backend === "supabase") return supabaseApi.setTaskLabels(id, labelIds);
    return request<{ task: ApiTask }>(`/api/tasks/${encodeURIComponent(id)}/labels`, {
      method: "PATCH",
      body: { labelIds },
    });
  },
  async setTaskAssignees(id: string, userIds: string[]) {
    if (backend === "supabase") return supabaseApi.setTaskAssignees(id, userIds);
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
  async updateChecklistItem(
    id: string,
    input: { label?: string; completed?: boolean; commitSha?: string },
  ) {
    if (backend === "supabase") return supabaseApi.updateChecklistItem(id, input);
    return request<{ item: ApiChecklistItem }>(`/api/checklist/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body: input,
    });
  },
  async deleteChecklistItem(id: string) {
    if (backend === "supabase") return supabaseApi.deleteChecklistItem(id);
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
    if (backend === "supabase") return supabaseApi.listComments(taskId);
    return request<{ comments: ApiComment[] }>(`/api/tasks/${encodeURIComponent(taskId)}/comments`);
  },
  async createComment(taskId: string, body: string) {
    if (backend === "supabase") return supabaseApi.createComment(taskId, body);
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
