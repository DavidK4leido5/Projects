import { useMutation, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useCallback, useMemo } from "react";
import { toast } from "sonner";
import { taskflowApi } from "@/lib/api";
import { invalidateWorkspace } from "@/lib/query-invalidation";
import { queryKeys } from "@/lib/query-keys";
import {
  applyPendingMove,
  applyTaskOverlay,
  applyTaskOverlays,
  type PendingTaskMove,
  type TaskPatch,
} from "@/lib/task-overlay";
import { useAppStore, type PendingState } from "@/stores/app-store";
import type { Member, Priority, Task, TaskStatus, TaskType } from "@/types/task";

/**
 * Optimistic task mutations.
 *
 * Every write first lands in the app store pending queues, then the request is
 * issued. Overlays are only cleared once the refreshed workspace actually
 * contains the confirmed state, so a card never snaps back to stale data. The
 * pending epoch fences late callbacks after a logout or identity switch.
 *
 * Server data still lives in TanStack Query; nothing here copies workspace rows
 * into Zustand.
 */

export interface TaskUpdateInput {
  boardId?: string;
  title?: string;
  subtitle?: string;
  description?: string;
  status?: TaskStatus;
  priority?: Priority;
  taskType?: TaskType;
  pullRequestUrl?: string | null;
  dueAt?: string | null;
}

export interface CreateTaskDetailsInput {
  boardId: string;
  title: string;
  subtitle?: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  taskType: TaskType;
  pullRequestUrl?: string;
  dueAt?: string | null;
  labelIds?: string[];
  assigneeIds?: string[];
  checklistLabels?: string[];
}

function errorText(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function sameIds(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  const seen = new Set(a);
  return b.every((id) => seen.has(id));
}

/* ------------------------------------------------------------------ */
/* Overlay selectors                                                   */
/* ------------------------------------------------------------------ */

export function usePendingTaskState(): PendingState {
  return useAppStore((state) => state.pending);
}

/** Board-level view: server tasks plus every queued patch/move/assignee/toggle. */
export function useTaskOverlays(tasks: Task[], members: readonly Member[]): Task[] {
  const pending = usePendingTaskState();
  return useMemo(
    () =>
      applyTaskOverlays(
        tasks,
        {
          patches: pending.taskPatches,
          checklistToggles: pending.checklistToggles,
          assigneeTargets: pending.assigneeQueue,
          moves: pending.taskMoves,
        },
        members,
      ),
    [members, pending, tasks],
  );
}

/** Task-page view: one server task plus its queued overlays. */
export function useTaskOverlay(
  task: Task | undefined,
  members: readonly Member[],
): Task | undefined {
  const pending = usePendingTaskState();
  return useMemo(() => {
    if (!task) return undefined;
    const patch = pending.taskPatches[task.id];
    const assigneeTarget = pending.assigneeQueue[task.id];
    let latestMove: PendingTaskMove | undefined;
    for (const move of pending.taskMoves) {
      if (move.taskId === task.id) latestMove = move;
    }
    if (
      !patch &&
      !assigneeTarget &&
      !latestMove &&
      Object.keys(pending.checklistToggles).length === 0
    ) {
      return task;
    }
    const overlaid = applyTaskOverlay(
      task,
      { patch, checklistToggles: pending.checklistToggles, assigneeTarget },
      members,
    );
    if (!latestMove) return overlaid;
    return applyPendingMove([overlaid], latestMove)[0] ?? overlaid;
  }, [members, pending, task]);
}

/* ------------------------------------------------------------------ */
/* Serial queues                                                       */
/* ------------------------------------------------------------------ */

const taskMoveChains = new Map<string, Promise<void>>();

function enqueueTaskMove(taskId: string, operation: () => Promise<void>): void {
  const previous = taskMoveChains.get(taskId) ?? Promise.resolve();
  const next = previous.then(operation, operation);
  taskMoveChains.set(taskId, next);
  const cleanup = () => {
    if (taskMoveChains.get(taskId) === next) taskMoveChains.delete(taskId);
  };
  void next.then(cleanup, cleanup);
}

const assigneeInFlight = new Set<string>();
const checklistInFlight = new Set<string>();

/* ------------------------------------------------------------------ */
/* Client-side queue flushers                                          */
/* ------------------------------------------------------------------ */

async function flushTaskMove(client: QueryClient, taskId: string, epoch: number): Promise<void> {
  const store = useAppStore.getState();
  if (store.pending.epoch !== epoch) return;
  const move = store.pending.taskMoves.find((entry) => entry.taskId === taskId);
  if (!move) return;

  try {
    await taskflowApi.updateTask(taskId, { status: move.status });
  } catch (error) {
    if (useAppStore.getState().pending.epoch !== epoch) return;
    useAppStore.getState().shiftTaskMove(taskId, epoch);
    if (!useAppStore.getState().pending.taskMoves.some((entry) => entry.taskId === taskId)) {
      invalidateWorkspace(client);
    }
    toast.error(errorText(error, "Could not move the task"));
    return;
  }

  if (useAppStore.getState().pending.epoch !== epoch) return;
  const remaining = useAppStore
    .getState()
    .pending.taskMoves.filter((entry) => entry.taskId === taskId);
  if (remaining.length <= 1) {
    // Keep the optimistic card in place until the workspace has the new status.
    await client.invalidateQueries({ queryKey: queryKeys.workspaceRoot });
    if (useAppStore.getState().pending.epoch !== epoch) return;
  }
  useAppStore.getState().shiftTaskMove(taskId, epoch);
}

async function flushAssigneeTarget(
  client: QueryClient,
  taskId: string,
  epoch: number,
): Promise<boolean> {
  if (assigneeInFlight.has(taskId)) return true;
  assigneeInFlight.add(taskId);
  try {
    for (;;) {
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const entry = useAppStore.getState().pending.assigneeQueue[taskId];
      if (!entry) return true;
      useAppStore.getState().setAssigneeInFlight(taskId, true);
      try {
        await taskflowApi.setTaskAssignees(taskId, entry.userIds);
      } catch (error) {
        if (useAppStore.getState().pending.epoch === epoch) {
          useAppStore.getState().settleAssigneeTarget(taskId, epoch);
          invalidateWorkspace(client);
          toast.error(errorText(error, "Could not update assignees"));
        }
        return false;
      }
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const latest = useAppStore.getState().pending.assigneeQueue[taskId];
      if (!latest) return true;
      if (!sameIds(latest.userIds, entry.userIds)) continue;
      await client.invalidateQueries({ queryKey: queryKeys.workspaceRoot });
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const settled = useAppStore.getState().pending.assigneeQueue[taskId];
      if (!settled || sameIds(settled.userIds, entry.userIds)) {
        useAppStore.getState().settleAssigneeTarget(taskId, epoch);
      }
      return true;
    }
  } finally {
    assigneeInFlight.delete(taskId);
    useAppStore.getState().setAssigneeInFlight(taskId, false);
  }
}

async function flushChecklistToggle(
  client: QueryClient,
  taskId: string,
  itemId: string,
  epoch: number,
): Promise<boolean> {
  const key = taskId + ":" + itemId;
  if (checklistInFlight.has(key)) return true;
  checklistInFlight.add(key);
  try {
    for (;;) {
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const toggle = useAppStore.getState().pending.checklistToggles[itemId];
      if (!toggle || toggle.taskId !== taskId) return true;
      try {
        await taskflowApi.updateChecklistItem(itemId, { completed: toggle.completed });
      } catch (error) {
        if (useAppStore.getState().pending.epoch === epoch) {
          useAppStore.getState().settleChecklistToggle(itemId, epoch);
          invalidateWorkspace(client);
          toast.error(errorText(error, "Could not update the checklist"));
        }
        return false;
      }
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const latest = useAppStore.getState().pending.checklistToggles[itemId];
      if (latest && latest.taskId === taskId && latest.completed !== toggle.completed) continue;
      await client.invalidateQueries({ queryKey: queryKeys.workspaceRoot });
      if (useAppStore.getState().pending.epoch !== epoch) return false;
      const settled = useAppStore.getState().pending.checklistToggles[itemId];
      if (!settled || settled.taskId !== taskId || settled.completed === toggle.completed) {
        useAppStore.getState().settleChecklistToggle(itemId, epoch);
      }
      return true;
    }
  } finally {
    checklistInFlight.delete(key);
  }
}

/* ------------------------------------------------------------------ */
/* Patch finalization                                                  */
/* ------------------------------------------------------------------ */

const pendingPatchCounts = new Map<string, number>();

function finishPatchRequest(taskId: string): number {
  const next = Math.max(0, (pendingPatchCounts.get(taskId) ?? 1) - 1);
  if (next === 0) {
    pendingPatchCounts.delete(taskId);
  } else {
    pendingPatchCounts.set(taskId, next);
  }
  return next;
}

async function flushTaskPatch(
  client: QueryClient,
  taskId: string,
  epoch: number,
  input: TaskUpdateInput,
): Promise<void> {
  try {
    await taskflowApi.updateTask(taskId, input);
  } catch (error) {
    const remaining = finishPatchRequest(taskId);
    if (useAppStore.getState().pending.epoch !== epoch) return;
    toast.error(errorText(error, "Could not update the task"));
    if (remaining === 0) {
      useAppStore.getState().settleTaskPatch(taskId, epoch);
      invalidateWorkspace(client);
    }
    return;
  }

  const remaining = finishPatchRequest(taskId);
  if (useAppStore.getState().pending.epoch !== epoch) return;
  if (remaining > 0) return;
  await client.invalidateQueries({ queryKey: queryKeys.workspaceRoot });
  if (useAppStore.getState().pending.epoch !== epoch) return;
  if ((pendingPatchCounts.get(taskId) ?? 0) > 0) return;
  useAppStore.getState().settleTaskPatch(taskId, epoch);
}

/* ------------------------------------------------------------------ */
/* Hook                                                                */
/* ------------------------------------------------------------------ */

export interface TaskMutations {
  moveTask: (taskId: string, status: TaskStatus, index?: number) => void;
  patchTask: (taskId: string, patch: TaskPatch, input: TaskUpdateInput) => void;
  setAssignees: (taskId: string, userIds: string[]) => void;
  toggleChecklistItem: (taskId: string, itemId: string, completed: boolean) => Promise<boolean>;
  createTaskWithDetails: ReturnType<typeof useCreateTaskWithDetails>;
}

/**
 * One serialized request per task for moves/assignees/checklist. Rapid moves or
 * picker toggles coalesce to the latest desired state, and the overlay only
 * settles after the workspace refetch confirms it.
 */
export function useTaskMutations(): TaskMutations {
  const queryClient = useQueryClient();
  const createTaskWithDetails = useCreateTaskWithDetails();

  const moveTask = useCallback(
    (taskId: string, status: TaskStatus, index = Number.MAX_SAFE_INTEGER) => {
      const epoch = useAppStore.getState().queueTaskMove({ taskId, status, index });
      enqueueTaskMove(taskId, () => flushTaskMove(queryClient, taskId, epoch));
    },
    [queryClient],
  );

  const patchTask = useCallback(
    (taskId: string, patch: TaskPatch, input: TaskUpdateInput) => {
      const store = useAppStore.getState();
      const epoch = store.pending.epoch;
      store.queueTaskPatch(taskId, patch);
      pendingPatchCounts.set(taskId, (pendingPatchCounts.get(taskId) ?? 0) + 1);
      void flushTaskPatch(queryClient, taskId, epoch, input);
    },
    [queryClient],
  );

  const setAssignees = useCallback(
    (taskId: string, userIds: string[]) => {
      const epoch = useAppStore.getState().pending.epoch;
      useAppStore.getState().queueAssigneeTarget(taskId, userIds);
      void flushAssigneeTarget(queryClient, taskId, epoch);
    },
    [queryClient],
  );

  const toggleChecklistItem = useCallback(
    async (taskId: string, itemId: string, completed: boolean): Promise<boolean> => {
      const epoch = useAppStore.getState().queueChecklistToggle({ itemId, taskId, completed });
      return flushChecklistToggle(queryClient, taskId, itemId, epoch);
    },
    [queryClient],
  );

  return useMemo(
    () => ({ moveTask, patchTask, setAssignees, toggleChecklistItem, createTaskWithDetails }),
    [createTaskWithDetails, moveTask, patchTask, setAssignees, toggleChecklistItem],
  );
}

/**
 * Create a task plus its checklist, labels, and assignees in one mutation.
 * Details are applied sequentially (the API has no batch endpoint) and the
 * workspace is invalidated once at the end instead of after every step.
 */
export function useCreateTaskWithDetails() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateTaskDetailsInput) => {
      const { task } = await taskflowApi.createTask({
        boardId: input.boardId,
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        status: input.status,
        priority: input.priority,
        taskType: input.taskType,
        pullRequestUrl: input.pullRequestUrl,
        dueAt: input.dueAt ?? null,
      });
      for (const label of input.checklistLabels ?? []) {
        await taskflowApi.addChecklistItem(task.id, label);
      }
      if (input.labelIds && input.labelIds.length > 0) {
        await taskflowApi.setTaskLabels(task.id, input.labelIds);
      }
      if (input.assigneeIds && input.assigneeIds.length > 0) {
        await taskflowApi.setTaskAssignees(task.id, input.assigneeIds);
      }
      return task;
    },
    onSettled: () => invalidateWorkspace(queryClient),
  });
}

/** Pending move count for a task, used by tests and debugging. */
export function pendingMoveCount(taskId: string): number {
  return useAppStore
    .getState()
    .pending.taskMoves.filter((move: PendingTaskMove) => move.taskId === taskId).length;
}
