import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import type { WorkspaceData } from "@/lib/mappers";
import {
  appendChecklistItem,
  applyBoardUpdate,
  applyTaskUpdate,
  buildTempBoard,
  buildTempTask,
  createTempId,
  insertBoard,
  insertTask,
  mapApiBoard,
  mapApiChecklistItem,
  mapApiTask,
  notifyMutationError,
  removeBoardById,
  removeChecklistItemById,
  removeTaskById,
  replaceBoardById,
  replaceChecklistItemById,
  replaceTaskById,
  reorderChecklistItems,
  restoreWorkspace,
  setTaskAssigneeIds,
  setTaskLabelIds,
  snapshotWorkspace,
  updateChecklistItemById,
  updateWorkspace,
} from "@/lib/optimistic";
import { taskflowApi } from "@/lib/api";
import { invalidateWorkspace } from "@/lib/query-invalidation";
import { queryKeys, workspaceQueryOptions } from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";
import type { ChecklistItem, Priority, TaskStatus } from "@/types/task";

/** Root key kept for invalidation call sites (pages, realtime provider). */
export const workspaceKey = queryKeys.workspaceRoot;

export function useWorkspace(): WorkspaceData {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(workspaceQueryOptions(userId));
  return data;
}

/* ------------------------------------------------------------------ */
/* Optimistic mutation plumbing                                        */
/* ------------------------------------------------------------------ */

interface OptimisticMutationState<TContext> {
  snapshot: ReturnType<typeof snapshotWorkspace>;
  optimistic: TContext | undefined;
}

interface OptimisticWorkspaceMutationOptions<TInput, TResult, TContext> {
  mutationFn: (input: TInput) => Promise<TResult>;
  /** Immediate cache write; the returned context is passed to reconcile. */
  prepare: (
    workspace: WorkspaceData,
    input: TInput,
  ) => { workspace: WorkspaceData; context?: TContext };
  /** Server confirmation for creates. Updates reconcile via invalidation. */
  reconcile?: (
    workspace: WorkspaceData,
    result: TResult,
    input: TInput,
    context: TContext | undefined,
  ) => WorkspaceData;
  errorMessage: string;
}

/**
 * Snapshot the workspace cache, apply the change immediately, roll back and
 * toast once on failure, and refresh from the server when the request settles.
 * Callers can fire-and-forget: `mutate(input)` never waits for the server.
 */
function useOptimisticWorkspaceMutation<TInput, TResult, TContext = undefined>(
  options: OptimisticWorkspaceMutationOptions<TInput, TResult, TContext>,
) {
  const queryClient = useQueryClient();

  return useMutation<TResult, Error, TInput, OptimisticMutationState<TContext>>({
    mutationFn: options.mutationFn,
    onMutate: async (input) => {
      await queryClient.cancelQueries({ queryKey: queryKeys.workspaceRoot });
      const snapshot = snapshotWorkspace(queryClient);
      let optimistic: TContext | undefined;
      updateWorkspace(queryClient, (workspace) => {
        const prepared = options.prepare(workspace, input);
        optimistic = prepared.context;
        return prepared.workspace;
      });
      return { snapshot, optimistic };
    },
    onError: (error, _input, state) => {
      restoreWorkspace(queryClient, state?.snapshot);
      invalidateWorkspace(queryClient);
      notifyMutationError(error, options.errorMessage);
    },
    onSuccess: (result, input, state) => {
      if (!options.reconcile || !state) return;
      updateWorkspace(queryClient, (workspace) =>
        options.reconcile!(workspace, result, input, state.optimistic),
      );
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.workspaceRoot });
    },
  });
}

/* ------------------------------------------------------------------ */
/* Boards                                                              */
/* ------------------------------------------------------------------ */

export function useCreateBoard() {
  return useOptimisticWorkspaceMutation({
    mutationFn: (input: Parameters<typeof taskflowApi.createBoard>[0]) =>
      taskflowApi.createBoard(input),
    prepare: (workspace, input) => {
      const board = buildTempBoard(workspace, input);
      return { workspace: insertBoard(workspace, board), context: { tempId: board.id } };
    },
    reconcile: (workspace, result, _input, context) =>
      context
        ? replaceBoardById(workspace, context.tempId, mapApiBoard(result.board, workspace))
        : workspace,
    errorMessage: "Could not create the board",
  });
}

export function useUpdateBoard() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateBoard>[1];
    }) => taskflowApi.updateBoard(id, input),
    prepare: (workspace, { id, input }) => ({
      workspace: applyBoardUpdate(workspace, id, input),
    }),
    errorMessage: "Could not update the board",
  });
}

export function useDeleteBoard() {
  return useOptimisticWorkspaceMutation({
    mutationFn: (id: string) => taskflowApi.deleteBoard(id),
    prepare: (workspace, id) => ({ workspace: removeBoardById(workspace, id) }),
    errorMessage: "Could not delete the board",
  });
}

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

export function useCreateTask() {
  return useOptimisticWorkspaceMutation({
    mutationFn: (input: Parameters<typeof taskflowApi.createTask>[0]) =>
      taskflowApi.createTask(input),
    prepare: (workspace, input) => {
      const task = buildTempTask(workspace, {
        boardId: input.boardId,
        title: input.title,
        subtitle: input.subtitle,
        description: input.description,
        status: input.status as TaskStatus,
        priority: input.priority as Priority,
        taskType: input.taskType,
        pullRequestUrl: input.pullRequestUrl,
        dueDate: input.dueAt ? input.dueAt.slice(0, 10) : undefined,
      });
      return { workspace: insertTask(workspace, task), context: { tempId: task.id } };
    },
    reconcile: (workspace, result, _input, context) =>
      context
        ? replaceTaskById(workspace, context.tempId, mapApiTask(result.task, workspace))
        : workspace,
    errorMessage: "Could not create the task",
  });
}

export function useUpdateTask() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateTask>[1];
    }) => taskflowApi.updateTask(id, input),
    prepare: (workspace, { id, input }) => ({
      workspace: applyTaskUpdate(workspace, id, input),
    }),
    errorMessage: "Could not update the task",
  });
}

export function useDeleteTask() {
  return useOptimisticWorkspaceMutation({
    mutationFn: (id: string) => taskflowApi.deleteTask(id),
    prepare: (workspace, id) => ({ workspace: removeTaskById(workspace, id) }),
    errorMessage: "Could not delete the task",
  });
}

/* ------------------------------------------------------------------ */
/* Checklist                                                           */
/* ------------------------------------------------------------------ */

export function useAddChecklistItem() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({ taskId, label }: { taskId: string; label: string }) =>
      taskflowApi.addChecklistItem(taskId, label),
    prepare: (workspace, { taskId, label }) => {
      const item: ChecklistItem = { id: createTempId("check"), label, completed: false };
      return {
        workspace: appendChecklistItem(workspace, taskId, item),
        context: { taskId, itemId: item.id },
      };
    },
    reconcile: (workspace, result, _input, context) =>
      context
        ? replaceChecklistItemById(
            workspace,
            context.taskId,
            context.itemId,
            mapApiChecklistItem(result.item),
          )
        : workspace,
    errorMessage: "Could not add the checklist item",
  });
}

export function useUpdateChecklistItem() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: { label?: string; completed?: boolean; commitSha?: string };
    }) => taskflowApi.updateChecklistItem(id, input),
    prepare: (workspace, { id, input }) => ({
      workspace: updateChecklistItemById(workspace, id, (item) => ({
        ...item,
        ...(input.label !== undefined ? { label: input.label } : {}),
        ...(input.completed !== undefined ? { completed: input.completed } : {}),
        ...(input.commitSha !== undefined ? { commitSha: input.commitSha || undefined } : {}),
      })),
    }),
    errorMessage: "Could not update the checklist item",
  });
}

export function useDeleteChecklistItem() {
  return useOptimisticWorkspaceMutation({
    mutationFn: (id: string) => taskflowApi.deleteChecklistItem(id),
    prepare: (workspace, id) => ({ workspace: removeChecklistItemById(workspace, id) }),
    errorMessage: "Could not delete the checklist item",
  });
}

export function useReorderChecklist() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({ taskId, ids }: { taskId: string; ids: string[] }) =>
      taskflowApi.reorderChecklist(taskId, ids),
    prepare: (workspace, { taskId, ids }) => ({
      workspace: reorderChecklistItems(workspace, taskId, ids),
    }),
    errorMessage: "Could not reorder the checklist",
  });
}

/* ------------------------------------------------------------------ */
/* Task relations                                                      */
/* ------------------------------------------------------------------ */

export function useSetTaskLabels() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({ taskId, labelIds }: { taskId: string; labelIds: string[] }) =>
      taskflowApi.setTaskLabels(taskId, labelIds),
    prepare: (workspace, { taskId, labelIds }) => ({
      workspace: setTaskLabelIds(workspace, taskId, labelIds),
    }),
    errorMessage: "Could not update the labels",
  });
}

export function useSetTaskAssignees() {
  return useOptimisticWorkspaceMutation({
    mutationFn: ({ taskId, userIds }: { taskId: string; userIds: string[] }) =>
      taskflowApi.setTaskAssignees(taskId, userIds),
    prepare: (workspace, { taskId, userIds }) => ({
      workspace: setTaskAssigneeIds(workspace, taskId, userIds),
    }),
    errorMessage: "Could not update the assignees",
  });
}
