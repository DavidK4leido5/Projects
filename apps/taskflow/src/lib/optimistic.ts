import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import type { ApiTask } from "@/lib/api";
import { withBoardStats } from "@/lib/board-utils";
import { mapTask, toMember, type WorkspaceData } from "@/lib/mappers";
import { queryKeys } from "@/lib/query-keys";
import type { Board, BoardKind, BoardTint } from "@/types/board";
import type { ChecklistItem, Member, Priority, Task, TaskStatus, TaskType } from "@/types/task";

/**
 * Optimistic workspace cache layer.
 *
 * Server state stays in TanStack Query under queryKeys.workspaceRoot. Every
 * mutation snapshots the workspace cache, writes its optimistic change
 * immediately, and later either reconciles the server row (creates) or lets the
 * invalidation refetch reconcile (updates/deletes). On failure the snapshot is
 * restored and one error toast is shown.
 *
 * Rows created before the server answers use a temporary id (TEMP_ID_PREFIX) so
 * the UI has something stable to render and replace.
 */

/* ------------------------------------------------------------------ */
/* Temporary ids                                                       */
/* ------------------------------------------------------------------ */

export const TEMP_ID_PREFIX = "temp-";

let tempSequence = 0;

/** Stable unique id for an optimistic row; always starts with TEMP_ID_PREFIX. */
export function createTempId(kind = "row"): string {
  tempSequence += 1;
  return `${TEMP_ID_PREFIX}${kind}-${Date.now().toString(36)}-${tempSequence}`;
}

export function isTempId(id: string): boolean {
  return id.startsWith(TEMP_ID_PREFIX);
}

/* ------------------------------------------------------------------ */
/* Workspace cache primitives                                          */
/* ------------------------------------------------------------------ */

export type WorkspaceCacheSnapshot = Array<[QueryKey, WorkspaceData]>;

/** Snapshot of every cached workspace query, for rollback on failure. */
export function snapshotWorkspace(client: QueryClient): WorkspaceCacheSnapshot {
  return client
    .getQueriesData<WorkspaceData>({ queryKey: queryKeys.workspaceRoot })
    .filter((entry): entry is [QueryKey, WorkspaceData] => entry[1] !== undefined);
}

export function restoreWorkspace(
  client: QueryClient,
  snapshot: WorkspaceCacheSnapshot | undefined,
): void {
  if (!snapshot) return;
  for (const [queryKey, data] of snapshot) client.setQueryData(queryKey, data);
}

/** Apply an immediate optimistic change to every cached workspace. */
export function updateWorkspace(
  client: QueryClient,
  updater: (workspace: WorkspaceData) => WorkspaceData,
): void {
  client.setQueriesData<WorkspaceData>({ queryKey: queryKeys.workspaceRoot }, (current) =>
    current ? updater(current) : current,
  );
}

/** Snapshot first, then apply: the returned snapshot rolls the change back. */
export function beginOptimisticWorkspace(
  client: QueryClient,
  updater: (workspace: WorkspaceData) => WorkspaceData,
): WorkspaceCacheSnapshot {
  const snapshot = snapshotWorkspace(client);
  updateWorkspace(client, updater);
  return snapshot;
}

/**
 * One error toast per failed mutation. 401 is an auth event (the session layer
 * resets the app) and 403 is already toasted by the global mutation cache, so
 * both are skipped here to avoid a second toast.
 */
export function notifyMutationError(error: unknown, fallback: string): void {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return;
  toast.error(error instanceof Error && error.message ? error.message : fallback);
}

/* ------------------------------------------------------------------ */
/* Workspace reducers                                                  */
/* ------------------------------------------------------------------ */

/**
 * Board cards render taskCounts/progress from the Board row, so every task
 * change must refresh the derived board stats in the same cache write.
 */
function recomputeBoards(workspace: WorkspaceData): WorkspaceData {
  const tasksByBoard = new Map<string, Task[]>();
  for (const task of workspace.tasks) {
    const tasks = tasksByBoard.get(task.boardId);
    if (tasks) tasks.push(task);
    else tasksByBoard.set(task.boardId, [task]);
  }
  return {
    ...workspace,
    boards: workspace.boards.map((board) =>
      withBoardStats(board, tasksByBoard.get(board.id) ?? []),
    ),
  };
}

export function insertBoard(workspace: WorkspaceData, board: Board): WorkspaceData {
  return { ...workspace, boards: [...workspace.boards, board] };
}

export function updateBoardById(
  workspace: WorkspaceData,
  boardId: string,
  update: (board: Board) => Board,
): WorkspaceData {
  let changed = false;
  const boards = workspace.boards.map((board) => {
    if (board.id !== boardId) return board;
    changed = true;
    return update(board);
  });
  return changed ? { ...workspace, boards } : workspace;
}

export function removeBoardById(workspace: WorkspaceData, boardId: string): WorkspaceData {
  const boards = workspace.boards.filter((board) => board.id !== boardId);
  if (boards.length === workspace.boards.length) return workspace;
  const tasks = workspace.tasks.filter((task) => task.boardId !== boardId);
  return recomputeBoards({ ...workspace, boards, tasks });
}

/** Swap a temporary board row for the confirmed server row. */
export function replaceBoardById(
  workspace: WorkspaceData,
  previousId: string,
  board: Board,
): WorkspaceData {
  const index = workspace.boards.findIndex((item) => item.id === previousId);
  if (index === -1) {
    // A refetch may have already delivered the server row; never duplicate it.
    const existing = workspace.boards.findIndex((item) => item.id === board.id);
    if (existing === -1) return insertBoard(workspace, board);
    const boards = [...workspace.boards];
    boards[existing] = board;
    return { ...workspace, boards };
  }
  const boards = [...workspace.boards];
  boards[index] = board;
  return { ...workspace, boards };
}

export function insertTask(workspace: WorkspaceData, task: Task): WorkspaceData {
  return recomputeBoards({ ...workspace, tasks: [...workspace.tasks, task] });
}

export function updateTaskById(
  workspace: WorkspaceData,
  taskId: string,
  update: (task: Task) => Task,
): WorkspaceData {
  let changed = false;
  const tasks = workspace.tasks.map((task) => {
    if (task.id !== taskId) return task;
    changed = true;
    return update(task);
  });
  return changed ? recomputeBoards({ ...workspace, tasks }) : workspace;
}

export function removeTaskById(workspace: WorkspaceData, taskId: string): WorkspaceData {
  const tasks = workspace.tasks.filter((task) => task.id !== taskId);
  return tasks.length === workspace.tasks.length
    ? workspace
    : recomputeBoards({ ...workspace, tasks });
}

/** Swap a temporary task row for the confirmed server row. */
export function replaceTaskById(
  workspace: WorkspaceData,
  previousId: string,
  task: Task,
): WorkspaceData {
  const index = workspace.tasks.findIndex((item) => item.id === previousId);
  if (index === -1) {
    // A refetch may have already delivered the server row; never duplicate it.
    const existing = workspace.tasks.findIndex((item) => item.id === task.id);
    if (existing === -1) return insertTask(workspace, task);
    const tasks = [...workspace.tasks];
    tasks[existing] = task;
    return recomputeBoards({ ...workspace, tasks });
  }
  const tasks = [...workspace.tasks];
  tasks[index] = task;
  return recomputeBoards({ ...workspace, tasks });
}

/* ------------------------------------------------------------------ */
/* Checklist reducers                                                  */
/* ------------------------------------------------------------------ */

function taskIdForChecklistItem(workspace: WorkspaceData, itemId: string): string | undefined {
  for (const task of workspace.tasks) {
    if (task.checklist.some((item) => item.id === itemId)) return task.id;
  }
  return undefined;
}

export function appendChecklistItem(
  workspace: WorkspaceData,
  taskId: string,
  item: ChecklistItem,
): WorkspaceData {
  return updateTaskById(workspace, taskId, (task) => ({
    ...task,
    checklist: [...task.checklist, item],
  }));
}

export function updateChecklistItemById(
  workspace: WorkspaceData,
  itemId: string,
  update: (item: ChecklistItem) => ChecklistItem,
): WorkspaceData {
  const taskId = taskIdForChecklistItem(workspace, itemId);
  if (!taskId) return workspace;
  return updateTaskById(workspace, taskId, (task) => ({
    ...task,
    checklist: task.checklist.map((item) => (item.id === itemId ? update(item) : item)),
  }));
}

export function removeChecklistItemById(workspace: WorkspaceData, itemId: string): WorkspaceData {
  const taskId = taskIdForChecklistItem(workspace, itemId);
  if (!taskId) return workspace;
  return updateTaskById(workspace, taskId, (task) => ({
    ...task,
    checklist: task.checklist.filter((item) => item.id !== itemId),
  }));
}

/** Swap a temporary checklist row for the confirmed server row. */
export function replaceChecklistItemById(
  workspace: WorkspaceData,
  taskId: string,
  itemId: string,
  item: ChecklistItem,
): WorkspaceData {
  return updateTaskById(workspace, taskId, (task) => ({
    ...task,
    checklist: task.checklist.map((current) => (current.id === itemId ? item : current)),
  }));
}

export function reorderChecklistItems(
  workspace: WorkspaceData,
  taskId: string,
  itemIds: string[],
): WorkspaceData {
  return updateTaskById(workspace, taskId, (task) => {
    const byId = new Map(task.checklist.map((item) => [item.id, item]));
    const requested = new Set(itemIds);
    const checklist = itemIds.flatMap((id) => {
      const item = byId.get(id);
      return item ? [item] : [];
    });
    for (const item of task.checklist) {
      if (!requested.has(item.id)) checklist.push(item);
    }
    return { ...task, checklist };
  });
}

/* ------------------------------------------------------------------ */
/* Task relation reducers                                              */
/* ------------------------------------------------------------------ */

export function setTaskLabelIds(
  workspace: WorkspaceData,
  taskId: string,
  labelIds: string[],
): WorkspaceData {
  const directory = new Map(workspace.labels.map((label) => [label.id, label]));
  const labels = labelIds.flatMap((id) => {
    const label = directory.get(id);
    return label ? [label] : [];
  });
  return updateTaskById(workspace, taskId, (task) => ({ ...task, labels }));
}

export function setTaskAssigneeIds(
  workspace: WorkspaceData,
  taskId: string,
  userIds: string[],
): WorkspaceData {
  const directory = new Map<string, Member>();
  for (const member of workspace.members) directory.set(member.id, member);
  const seen = new Set<string>();
  const assignees: Member[] = [];
  for (const id of userIds) {
    if (seen.has(id)) continue;
    seen.add(id);
    assignees.push(directory.get(id) ?? toMember(id, ""));
  }
  return updateTaskById(workspace, taskId, (task) => ({ ...task, assignees }));
}

/* ------------------------------------------------------------------ */
/* Server response mapping                                             */
/* ------------------------------------------------------------------ */

/** The subset of a board API row the workspace mapper needs. */
export interface BoardApiRow {
  id: string;
  name: string;
  description: string;
  kind: Board["kind"];
  tint: string;
  icon: string;
  pinned: boolean;
  archived: boolean;
  createdBy: string;
  updatedAt: string;
  role?: Board["role"];
  memberCount?: number;
}

/** Same mapping mapWorkspace applies to one board row. */
export function mapApiBoard(board: BoardApiRow, workspace: WorkspaceData): Board {
  return withBoardStats(
    {
      id: board.id,
      name: board.name,
      description: board.description || undefined,
      kind: board.kind,
      tint: board.tint as BoardTint,
      icon: board.icon,
      pinned: board.pinned,
      archived: board.archived,
      members: [workspace.currentUser],
      role: board.role ?? workspace.currentUser.role ?? "USER",
      memberCount: board.memberCount ?? 1,
      updatedAt: board.updatedAt,
      createdBy: board.createdBy,
    },
    workspace.tasks.filter((task) => task.boardId === board.id),
  );
}

/** Same mapping mapWorkspace applies to one task row. */
export function mapApiTask(task: ApiTask, workspace: WorkspaceData): Task {
  const members = new Map<string, Member>();
  for (const member of workspace.members) members.set(member.id, member);
  return mapTask(task, members);
}

/** The subset of a checklist API row the workspace mapper needs. */
export interface ChecklistItemApiRow {
  id: string;
  label: string;
  completed: boolean;
  commitSha: string | null;
}

export function mapApiChecklistItem(item: ChecklistItemApiRow): ChecklistItem {
  return {
    id: item.id,
    label: item.label,
    completed: item.completed,
    commitSha: item.commitSha || undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Draft builders                                                      */
/* ------------------------------------------------------------------ */

export interface NewBoardDraft {
  name: string;
  description?: string;
  kind: string;
  tint: string;
  icon: string;
  pinned?: boolean;
  archived?: boolean;
}

/** Board row rendered while the create request is in flight. */
export function buildTempBoard(workspace: WorkspaceData, draft: NewBoardDraft): Board {
  return withBoardStats(
    {
      id: createTempId("board"),
      name: draft.name,
      description: draft.description || undefined,
      kind: draft.kind as BoardKind,
      tint: draft.tint as BoardTint,
      icon: draft.icon,
      pinned: draft.pinned ?? false,
      archived: draft.archived ?? false,
      members: [workspace.currentUser],
      role: workspace.currentUser.role ?? "USER",
      memberCount: 1,
      updatedAt: new Date().toISOString(),
      createdBy: workspace.currentUser.id,
    },
    [],
  );
}

export interface NewTaskDraft {
  boardId: string;
  title: string;
  subtitle?: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  taskType: TaskType;
  pullRequestUrl?: string;
  dueDate?: string;
  labelIds?: string[];
  assigneeIds?: string[];
  checklistLabels?: string[];
}

/** Task row rendered while the create request is in flight. */
export function buildTempTask(workspace: WorkspaceData, draft: NewTaskDraft): Task {
  const labelsById = new Map(workspace.labels.map((label) => [label.id, label]));
  const membersById = new Map<string, Member>();
  for (const member of workspace.members) membersById.set(member.id, member);

  const labels = (draft.labelIds ?? []).flatMap((id) => {
    const label = labelsById.get(id);
    return label ? [label] : [];
  });
  const assignees = (draft.assigneeIds ?? []).flatMap((id) => {
    const member = membersById.get(id);
    return member ? [member] : [];
  });

  return {
    id: createTempId("task"),
    boardId: draft.boardId,
    title: draft.title,
    subtitle: draft.subtitle || undefined,
    description: draft.description || undefined,
    status: draft.status,
    priority: draft.priority,
    taskType: draft.taskType,
    pullRequestUrl: draft.pullRequestUrl || undefined,
    assignees,
    labels,
    dueDate: draft.dueDate,
    checklist: (draft.checklistLabels ?? []).map((label) => ({
      id: createTempId("check"),
      label,
      completed: false,
    })),
    commentsCount: 0,
    attachmentsCount: 0,
    createdAt: new Date().toISOString(),
    activity: [],
  };
}

/* ------------------------------------------------------------------ */
/* Optimistic mutation inputs                                          */
/* ------------------------------------------------------------------ */

export interface BoardUpdateInput {
  name?: string;
  description?: string;
  kind?: string;
  tint?: string;
  icon?: string;
  pinned?: boolean;
  archived?: boolean;
}

/** Apply the update-board request body to the cached board row. */
export function applyBoardUpdate(
  workspace: WorkspaceData,
  boardId: string,
  input: BoardUpdateInput,
): WorkspaceData {
  return updateBoardById(workspace, boardId, (board) => {
    const next: Board = { ...board, updatedAt: new Date().toISOString() };
    if (input.name !== undefined) next.name = input.name;
    if (input.description !== undefined) next.description = input.description || undefined;
    if (input.kind !== undefined) next.kind = input.kind as BoardKind;
    if (input.tint !== undefined) next.tint = input.tint as BoardTint;
    if (input.icon !== undefined) next.icon = input.icon;
    if (input.pinned !== undefined) next.pinned = input.pinned;
    if (input.archived !== undefined) next.archived = input.archived;
    return next;
  });
}

export interface TaskUpdateInput {
  boardId?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  status?: string;
  priority?: string;
  taskType?: TaskType;
  pullRequestUrl?: string | null;
  dueAt?: string | null;
}

/** Apply the update-task request body to the cached task row. */
export function applyTaskUpdate(
  workspace: WorkspaceData,
  taskId: string,
  input: TaskUpdateInput,
): WorkspaceData {
  return updateTaskById(workspace, taskId, (task) => {
    const next: Task = { ...task };
    if (input.boardId !== undefined) next.boardId = input.boardId;
    if (input.title !== undefined) next.title = input.title;
    if (input.subtitle !== undefined) next.subtitle = input.subtitle || undefined;
    if (input.description !== undefined) next.description = input.description || undefined;
    if (input.status !== undefined) next.status = input.status as TaskStatus;
    if (input.priority !== undefined) next.priority = input.priority as Priority;
    if (input.taskType !== undefined) next.taskType = input.taskType;
    if (input.pullRequestUrl !== undefined) {
      next.pullRequestUrl = input.pullRequestUrl || undefined;
    }
    if (input.dueAt !== undefined) {
      next.dueDate = input.dueAt ? input.dueAt.slice(0, 10) : undefined;
    }
    return next;
  });
}
