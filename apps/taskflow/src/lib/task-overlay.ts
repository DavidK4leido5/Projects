import type { Member, Priority, Task, TaskLabel, TaskStatus, TaskType } from "@/types/task";

/**
 * Pure optimistic-overlay helpers. Task hooks queue pending work in the app
 * store, then render applyTaskOverlays() over the server workspace; nothing in
 * this module touches React or Zustand.
 */

/** Fields the UI can patch optimistically before the server confirms. */
export interface TaskPatch {
  title?: string;
  subtitle?: string;
  description?: string;
  status?: TaskStatus;
  priority?: Priority;
  taskType?: TaskType;
  dueDate?: string | null;
  pullRequestUrl?: string | null;
  labels?: TaskLabel[];
  assignees?: Member[];
}

export interface PendingTaskMove {
  taskId: string;
  status: TaskStatus;
  index: number;
}

export interface PendingChecklistToggle {
  itemId: string;
  taskId: string;
  completed: boolean;
}

export interface PendingAssigneeTarget {
  /** Desired complete assignee set, in display order. */
  userIds: string[];
}

export function applyTaskPatch(task: Task, patch: TaskPatch | null | undefined): Task {
  if (!patch) return task;
  const next: Task = { ...task };
  if (patch.title !== undefined) next.title = patch.title;
  if (patch.subtitle !== undefined) next.subtitle = patch.subtitle;
  if (patch.description !== undefined) next.description = patch.description;
  if (patch.status !== undefined) next.status = patch.status;
  if (patch.priority !== undefined) next.priority = patch.priority;
  if (patch.taskType !== undefined) next.taskType = patch.taskType;
  if (patch.dueDate !== undefined) next.dueDate = patch.dueDate ?? undefined;
  if (patch.pullRequestUrl !== undefined) {
    next.pullRequestUrl = patch.pullRequestUrl ?? undefined;
  }
  if (patch.labels !== undefined) next.labels = patch.labels;
  if (patch.assignees !== undefined) next.assignees = patch.assignees;
  return next;
}

/** Same board-level move algorithm the board page uses for its local overlay. */
export function applyPendingMove(tasks: Task[], move: PendingTaskMove | null | undefined): Task[] {
  if (!move) return tasks;
  const task = tasks.find((item) => item.id === move.taskId);
  if (!task || task.status === move.status) return tasks;

  const rest = tasks.filter((item) => item.id !== move.taskId);
  const destination = rest.filter((item) => item.status === move.status);
  const moved: Task = { ...task, status: move.status };
  const insertAt = Math.max(0, Math.min(move.index, destination.length));

  if (insertAt >= destination.length) {
    const last = destination[destination.length - 1];
    if (!last) return [...rest, moved];
    const lastIndex = rest.findIndex((item) => item.id === last.id);
    return [...rest.slice(0, lastIndex + 1), moved, ...rest.slice(lastIndex + 1)];
  }

  const anchor = destination[insertAt];
  if (!anchor) return [...rest, moved];
  const anchorIndex = rest.findIndex((item) => item.id === anchor.id);
  return [...rest.slice(0, anchorIndex), moved, ...rest.slice(anchorIndex)];
}

/** Queue fold: the newest queued move per task wins for rendering. */
export function applyMoveQueue(tasks: Task[], moves: readonly PendingTaskMove[]): Task[] {
  if (moves.length === 0) return tasks;
  const latest = new Map<string, PendingTaskMove>();
  for (const move of moves) latest.set(move.taskId, move);
  let next = tasks;
  for (const move of latest.values()) next = applyPendingMove(next, move);
  return next;
}

function sameMemberIds(a: readonly Member[], b: readonly Member[]): boolean {
  if (a.length !== b.length) return false;
  return a.every((member, index) => member.id === b[index].id);
}

export function applyAssigneeQueue(
  task: Task,
  target: PendingAssigneeTarget | null | undefined,
  members: readonly Member[],
): Task {
  if (!target) return task;
  const directory = new Map<string, Member>();
  for (const member of task.assignees) directory.set(member.id, member);
  for (const member of members) directory.set(member.id, member);

  const seen = new Set<string>();
  const assignees: Member[] = [];
  for (const userId of target.userIds) {
    if (seen.has(userId)) continue;
    seen.add(userId);
    const member = directory.get(userId);
    if (member) assignees.push(member);
  }

  return sameMemberIds(task.assignees, assignees) ? task : { ...task, assignees };
}

/** Next desired assignee set for a click on the assignee picker. */
export function nextAssigneeIds(task: Task, userId: string): string[] {
  const ids = task.assignees.map((member) => member.id);
  return ids.includes(userId) ? ids.filter((id) => id !== userId) : [...ids, userId];
}

export function applyChecklistToggle(
  task: Task,
  toggle: PendingChecklistToggle | null | undefined,
): Task {
  if (!toggle || toggle.taskId !== task.id) return task;
  let changed = false;
  const checklist = task.checklist.map((item) => {
    if (item.id !== toggle.itemId || item.completed === toggle.completed) return item;
    changed = true;
    return { ...item, completed: toggle.completed };
  });
  return changed ? { ...task, checklist } : task;
}

export function applyChecklistToggles(
  task: Task,
  toggles: Readonly<Record<string, PendingChecklistToggle>>,
): Task {
  let next = task;
  for (const toggle of Object.values(toggles)) next = applyChecklistToggle(next, toggle);
  return next;
}

export interface TaskOverlay {
  patch?: TaskPatch;
  checklistToggles?: Readonly<Record<string, PendingChecklistToggle>>;
  assigneeTarget?: PendingAssigneeTarget;
}

export function applyTaskOverlay(
  task: Task,
  overlay: TaskOverlay | null | undefined,
  members: readonly Member[],
): Task {
  if (!overlay) return task;
  let next = applyTaskPatch(task, overlay.patch);
  if (overlay.checklistToggles) next = applyChecklistToggles(next, overlay.checklistToggles);
  if (overlay.assigneeTarget) next = applyAssigneeQueue(next, overlay.assigneeTarget, members);
  return next;
}

export interface TaskOverlaySources {
  patches?: Readonly<Record<string, TaskPatch>>;
  checklistToggles?: Readonly<Record<string, PendingChecklistToggle>>;
  assigneeTargets?: Readonly<Record<string, PendingAssigneeTarget>>;
  moves?: readonly PendingTaskMove[];
}

/** Render-ready view: server tasks plus every pending overlay. */
export function applyTaskOverlays(
  tasks: Task[],
  sources: TaskOverlaySources,
  members: readonly Member[],
): Task[] {
  const { patches, checklistToggles, assigneeTargets, moves } = sources;
  const hasOverlay = Boolean(patches || checklistToggles || assigneeTargets);
  const overlaid = hasOverlay
    ? tasks.map((task) => {
        const patch = patches?.[task.id];
        const target = assigneeTargets?.[task.id];
        if (!patch && !target && !checklistToggles) return task;
        return applyTaskOverlay(task, { patch, checklistToggles, assigneeTarget: target }, members);
      })
    : tasks;
  return moves && moves.length > 0 ? applyMoveQueue(overlaid, moves) : overlaid;
}
