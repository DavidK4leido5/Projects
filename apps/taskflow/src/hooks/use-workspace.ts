import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback } from "react";
import { taskflowApi } from "@/lib/api";
import type { WorkspaceData } from "@/lib/mappers";
import { invalidateWorkspace } from "@/lib/query-invalidation";
import { queryKeys, workspaceQueryOptions } from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";

/** Root key kept for invalidation call sites (pages, realtime provider). */
export const workspaceKey = queryKeys.workspaceRoot;

export function useWorkspace(): WorkspaceData {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(workspaceQueryOptions(userId));
  return data;
}

function useInvalidateWorkspace() {
  const queryClient = useQueryClient();
  return useCallback(() => invalidateWorkspace(queryClient), [queryClient]);
}

export function useCreateBoard() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: Parameters<typeof taskflowApi.createBoard>[0]) =>
      taskflowApi.createBoard(input),
    onSuccess: invalidate,
  });
}

export function useUpdateBoard() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateBoard>[1];
    }) => taskflowApi.updateBoard(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteBoard() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => taskflowApi.deleteBoard(id),
    onSuccess: invalidate,
  });
}

export function useCreateTask() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (input: Parameters<typeof taskflowApi.createTask>[0]) =>
      taskflowApi.createTask(input),
    onSuccess: invalidate,
  });
}

export function useUpdateTask() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateTask>[1];
    }) => taskflowApi.updateTask(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTask() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => taskflowApi.deleteTask(id),
    onSuccess: invalidate,
  });
}

export function useAddChecklistItem() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ taskId, label }: { taskId: string; label: string }) =>
      taskflowApi.addChecklistItem(taskId, label),
    onSuccess: invalidate,
  });
}

export function useUpdateChecklistItem() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({
      id,
      input,
    }: {
      id: string;
      input: { label?: string; completed?: boolean; commitSha?: string };
    }) => taskflowApi.updateChecklistItem(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteChecklistItem() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: (id: string) => taskflowApi.deleteChecklistItem(id),
    onSuccess: invalidate,
  });
}

export function useReorderChecklist() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ taskId, ids }: { taskId: string; ids: string[] }) =>
      taskflowApi.reorderChecklist(taskId, ids),
    onSuccess: invalidate,
  });
}

export function useSetTaskLabels() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ taskId, labelIds }: { taskId: string; labelIds: string[] }) =>
      taskflowApi.setTaskLabels(taskId, labelIds),
    onSuccess: invalidate,
  });
}

export function useSetTaskAssignees() {
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: ({ taskId, userIds }: { taskId: string; userIds: string[] }) =>
      taskflowApi.setTaskAssignees(taskId, userIds),
    onSuccess: invalidate,
  });
}
