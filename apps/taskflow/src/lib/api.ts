import type { Task, TaskInput, TaskUpdate } from "./types";

const configuredBaseUrl = import.meta.env.VITE_API_URL?.trim() || "http://localhost:8080";

export const API_BASE_URL = configuredBaseUrl.replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

interface RequestOptions {
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: unknown;
}

async function request<T>(path: string, token: string, options: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    Authorization: `Bearer ${token}`,
  };

  if (options.body !== undefined) {
    headers["Content-Type"] = "application/json";
  }

  let response: Response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError(
      `Could not reach the Taskflow API at ${API_BASE_URL}. Check that it is running and that VITE_API_URL is correct.`,
      0,
    );
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const rawBody = await response.text();
  let payload: unknown = null;

  if (rawBody) {
    try {
      payload = JSON.parse(rawBody);
    } catch {
      payload = rawBody;
    }
  }

  if (!response.ok) {
    throw new ApiError(readErrorMessage(payload, response.status), response.status);
  }

  return payload as T;
}

function readErrorMessage(payload: unknown, status: number): string {
  if (payload && typeof payload === "object") {
    for (const key of ["error", "message"] as const) {
      const value = (payload as Record<string, unknown>)[key];
      if (typeof value === "string" && value.trim()) {
        return value.trim();
      }
    }
  }

  if (typeof payload === "string" && payload.trim() && !payload.includes("<!DOCTYPE")) {
    return payload.trim().slice(0, 240);
  }

  return `The Taskflow API returned HTTP ${status}.`;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return "Something went wrong. Try again.";
}

export const taskflowApi = {
  async listTasks(token: string): Promise<Task[]> {
    const payload = await request<{ tasks?: Task[] }>("/api/tasks", token);
    return Array.isArray(payload?.tasks) ? payload.tasks : [];
  },

  async createTask(token: string, input: TaskInput): Promise<Task> {
    const payload = await request<{ task?: Task }>("/api/tasks", token, {
      method: "POST",
      body: input,
    });

    if (!payload?.task) {
      throw new ApiError("The API accepted the request but returned no task.", 500);
    }

    return payload.task;
  },

  async updateTask(token: string, id: string, input: TaskUpdate): Promise<Task> {
    const payload = await request<{ task?: Task }>(`/api/tasks/${encodeURIComponent(id)}`, token, {
      method: "PATCH",
      body: input,
    });

    if (!payload?.task) {
      throw new ApiError("The API accepted the update but returned no task.", 500);
    }

    return payload.task;
  },

  async deleteTask(token: string, id: string): Promise<void> {
    await request<void>(`/api/tasks/${encodeURIComponent(id)}`, token, {
      method: "DELETE",
    });
  },
};
