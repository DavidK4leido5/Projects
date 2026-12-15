import { supabase } from "./supabase";
import type { ApiTask, BootstrapPayload } from "./api";
import type { TaskType } from "@/types/task";

type Row = Record<string, unknown>;

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function dbTask(row: Row): ApiTask {
  const checklist = Array.isArray(row.checklist_items)
    ? (row.checklist_items as Row[]).map((item) => ({
        id: asString(item.id),
        taskId: asString(item.task_id),
        label: asString(item.label),
        completed: Boolean(item.completed),
        commitSha: item.commit_sha ? asString(item.commit_sha) : null,
        position: Number(item.position ?? 0),
      }))
    : [];
  const labels = Array.isArray(row.task_labels)
    ? (row.task_labels as Row[])
        .map((link) => link.labels as Row | null)
        .filter((label): label is Row => Boolean(label))
        .map((label) => ({
          id: asString(label.id),
          name: asString(label.name),
          tone: asString(label.tone, "slate"),
        }))
    : [];
  const assignees = Array.isArray(row.task_assignees)
    ? (row.task_assignees as Row[]).map((assignee) => ({
        userId: asString(assignee.user_id),
        email: asString(assignee.email),
      }))
    : [];
  return {
    id: asString(row.id),
    boardId: asString(row.board_id),
    title: asString(row.title),
    subtitle: asString(row.subtitle),
    description: asString(row.description),
    status: asString(row.status, "todo") as ApiTask["status"],
    priority: asString(row.priority, "medium") as ApiTask["priority"],
    taskType: asString(row.task_type, "generic") as TaskType,
    pullRequestUrl: row.pull_request_url ? asString(row.pull_request_url) : null,
    // Date-only column: keep YYYY-MM-DD even if an older row stored a timestamp.
    dueAt: row.due_at ? asString(row.due_at).slice(0, 10) : null,
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
    checklist,
    labels,
    assignees,
    commentsCount: Array.isArray(row.comments)
      ? Number((row.comments[0] as Row | undefined)?.count ?? 0)
      : 0,
    attachmentsCount: 0,
  };
}

function dbBoard(row: Row) {
  return {
    id: asString(row.id),
    name: asString(row.name),
    description: asString(row.description),
    kind: asString(row.kind, "team") as "personal" | "team" | "project",
    tint: asString(row.tint, "violet"),
    icon: asString(row.icon, "kanban"),
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    createdBy: asString(row.created_by),
    createdAt: asString(row.created_at),
    updatedAt: asString(row.updated_at),
  };
}

function throwIf(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

async function currentUser() {
  const { data, error } = await supabase.auth.getUser();
  throwIf(error);
  if (!data.user) throw new Error("Your session has expired. Sign in again.");
  return data.user;
}

export const supabaseApi = {
  async bootstrap(): Promise<BootstrapPayload> {
    const user = await currentUser();
    const client = supabase.schema("taskflow");
    const [boardsResult, tasksResult, labelsResult] = await Promise.all([
      client.from("boards").select("*").order("updated_at", { ascending: false }),
      client
        .from("tasks")
        .select("*, checklist_items(*), task_labels(labels(*)), task_assignees(*), comments(count)")
        .is("deleted_at", null)
        .order("created_at", { ascending: false }),
      client.from("labels").select("*").order("name"),
    ]);
    throwIf(boardsResult.error);
    throwIf(tasksResult.error);
    throwIf(labelsResult.error);
    return {
      boards: (boardsResult.data as Row[]).map(dbBoard),
      tasks: (tasksResult.data as Row[]).map(dbTask),
      labels: (labelsResult.data as Row[]).map((label) => ({
        id: asString(label.id),
        name: asString(label.name),
        tone: asString(label.tone, "slate"),
      })),
      user: {
        id: user.id,
        email: user.email ?? "",
        name: user.user_metadata?.name ?? (user.email ?? "").split("@")[0] ?? "Member",
        role: "USER" as const,
        isActive: true,
      },
      members: [],
    };
  },

  async createBoard(input: Record<string, unknown>) {
    const user = await currentUser();
    const { data, error } = await supabase
      .schema("taskflow")
      .from("boards")
      .insert({ ...input, created_by: user.id })
      .select("*")
      .single();
    throwIf(error);
    return { board: dbBoard(data as Row) };
  },

  async updateBoard(id: string, input: Record<string, unknown>) {
    const { data, error } = await supabase
      .schema("taskflow")
      .from("boards")
      .update({ ...input, updated_at: new Date().toISOString() })
      .eq("id", id)
      .select("*")
      .single();
    throwIf(error);
    return { board: dbBoard(data as Row) };
  },

  async deleteBoard(id: string) {
    const { error } = await supabase.schema("taskflow").from("boards").delete().eq("id", id);
    throwIf(error);
  },

  async createTask(input: Record<string, unknown>) {
    const user = await currentUser();
    const { data, error } = await supabase
      .schema("taskflow")
      .from("tasks")
      .insert({
        board_id: input.boardId,
        title: input.title,
        subtitle: input.subtitle ?? "",
        description: input.description ?? "",
        status: input.status,
        priority: input.priority,
        task_type: input.taskType ?? "generic",
        pull_request_url: input.pullRequestUrl || null,
        due_at: input.dueAt ?? null,
        created_by: user.id,
        created_by_email: user.email ?? "",
      })
      .select("*")
      .single();
    throwIf(error);
    return { task: dbTask(data as Row) };
  },

  async updateTask(id: string, input: Record<string, unknown>) {
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (input.boardId !== undefined) patch.board_id = input.boardId;
    if (input.title !== undefined) patch.title = input.title;
    if (input.subtitle !== undefined) patch.subtitle = input.subtitle;
    if (input.description !== undefined) patch.description = input.description;
    if (input.status !== undefined) patch.status = input.status;
    if (input.priority !== undefined) patch.priority = input.priority;
    if (input.taskType !== undefined) patch.task_type = input.taskType;
    if (input.pullRequestUrl !== undefined) patch.pull_request_url = input.pullRequestUrl || null;
    if (input.dueAt !== undefined) patch.due_at = input.dueAt;
    const { data, error } = await supabase
      .schema("taskflow")
      .from("tasks")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    throwIf(error);
    return { task: dbTask(data as Row) };
  },

  async deleteTask(id: string) {
    const { error } = await supabase
      .schema("taskflow")
      .from("tasks")
      .update({ deleted_at: new Date().toISOString() })
      .eq("id", id);
    throwIf(error);
  },

  async setTaskLabels(id: string, labelIds: string[]) {
    const client = supabase.schema("taskflow");
    const { error: deleteError } = await client.from("task_labels").delete().eq("task_id", id);
    throwIf(deleteError);
    if (labelIds.length > 0) {
      const { error } = await client
        .from("task_labels")
        .insert(labelIds.map((labelId) => ({ task_id: id, label_id: labelId })));
      throwIf(error);
    }
    return { task: null as unknown as ApiTask };
  },

  async setTaskAssignees(id: string, userIds: string[]) {
    const user = await currentUser();
    const client = supabase.schema("taskflow");
    const { error: deleteError } = await client.from("task_assignees").delete().eq("task_id", id);
    throwIf(deleteError);
    if (userIds.length > 0) {
      const { error } = await client
        .from("task_assignees")
        .insert(
          userIds.map((userId) => ({ task_id: id, user_id: userId, email: user.email ?? "" })),
        );
      throwIf(error);
    }
    return { task: null as unknown as ApiTask };
  },

  async addChecklistItem(taskId: string, label: string) {
    const { data, error } = await supabase
      .schema("taskflow")
      .from("checklist_items")
      .insert({ task_id: taskId, label, position: Date.now() })
      .select("*")
      .single();
    throwIf(error);
    const row = data as Row;
    return {
      item: {
        id: asString(row.id),
        taskId: asString(row.task_id),
        label: asString(row.label),
        completed: Boolean(row.completed),
        commitSha: row.commit_sha ? asString(row.commit_sha) : null,
        position: Number(row.position ?? 0),
      },
    };
  },

  async updateChecklistItem(id: string, input: Record<string, unknown>) {
    const patch: Record<string, unknown> = {};
    if (input.label !== undefined) patch.label = input.label;
    if (input.completed !== undefined) patch.completed = input.completed;
    if (input.commitSha !== undefined) patch.commit_sha = input.commitSha || null;
    const { data, error } = await supabase
      .schema("taskflow")
      .from("checklist_items")
      .update(patch)
      .eq("id", id)
      .select("*")
      .single();
    throwIf(error);
    const row = data as Row;
    return {
      item: {
        id: asString(row.id),
        taskId: asString(row.task_id),
        label: asString(row.label),
        completed: Boolean(row.completed),
        commitSha: row.commit_sha ? asString(row.commit_sha) : null,
        position: Number(row.position ?? 0),
      },
    };
  },

  async deleteChecklistItem(id: string) {
    const { error } = await supabase
      .schema("taskflow")
      .from("checklist_items")
      .delete()
      .eq("id", id);
    throwIf(error);
  },

  async reorderChecklist(_taskId: string, ids: string[]) {
    const client = supabase.schema("taskflow");
    await Promise.all(
      ids.map((id, position) => client.from("checklist_items").update({ position }).eq("id", id)),
    );
    return { task: null as unknown as ApiTask };
  },

  async listComments(taskId: string) {
    const { data, error } = await supabase
      .schema("taskflow")
      .from("comments")
      .select("*")
      .eq("task_id", taskId)
      .order("created_at");
    throwIf(error);
    return {
      comments: (data as Row[]).map((row) => ({
        id: asString(row.id),
        taskId: asString(row.task_id),
        authorId: asString(row.author_id),
        authorEmail: asString(row.author_email),
        body: asString(row.body),
        createdAt: asString(row.created_at),
      })),
    };
  },

  async createComment(taskId: string, body: string) {
    const user = await currentUser();
    const { data, error } = await supabase
      .schema("taskflow")
      .from("comments")
      .insert({
        task_id: taskId,
        author_id: user.id,
        author_email: user.email ?? "",
        body,
      })
      .select("*")
      .single();
    throwIf(error);
    const row = data as Row;
    return {
      comment: {
        id: asString(row.id),
        taskId: asString(row.task_id),
        authorId: asString(row.author_id),
        authorEmail: asString(row.author_email),
        body: asString(row.body),
        createdAt: asString(row.created_at),
      },
    };
  },
};
