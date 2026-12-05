import {
  useMutation,
  useQueryClient,
  useSuspenseQuery,
  type UseMutationResult,
} from "@tanstack/react-query";
import { useCallback } from "react";
import { setAuthSession, taskflowApi } from "@/lib/api";
import { mapComments, mapWorkspace, type WorkspaceData } from "@/lib/mappers";
import { useSession } from "@/lib/auth-store";

export const workspaceKey = ["workspace"] as const;
export const commentsKey = (taskId: string) => ["comments", taskId] as const;

function useRequiredSession() {
  const session = useSession();
  if (!session) throw new Error("Your session has expired. Sign in again.");
  return session;
}

export function useWorkspace(): WorkspaceData {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: [...workspaceKey, session.user.id],
    queryFn: async () => {
      setAuthSession(session);
      return mapWorkspace(await taskflowApi.bootstrap());
    },
    staleTime: 30_000,
  });
  return data;
}

export function useTaskComments(taskId: string) {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: [...commentsKey(taskId), session.user.id],
    queryFn: async () => {
      setAuthSession(session);
      const { comments } = await taskflowApi.listComments(taskId);
      return mapComments(comments, {
        id: session.user.id,
        name: session.user.email?.split("@")[0] ?? "You",
      });
    },
    staleTime: 15_000,
  });
  return data;
}

function useInvalidateWorkspace() {
  const client = useQueryClient();
  return useCallback(() => {
    void client.invalidateQueries({ queryKey: workspaceKey });
    void client.invalidateQueries({ queryKey: ["comments"] });
  }, [client]);
}

function useToken() {
  const session = useRequiredSession();
  return useCallback(async () => {
    setAuthSession(session);
  }, [session]);
}

export function useCreateBoard() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async (input: Parameters<typeof taskflowApi.createBoard>[0]) => {
      await token();
      return taskflowApi.createBoard(input);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateBoard() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateBoard>[1];
    }) => {
      await token();
      return taskflowApi.updateBoard(id, input);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteBoard() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async (id: string) => {
      await token();
      return taskflowApi.deleteBoard(id);
    },
    onSuccess: invalidate,
  });
}

export function useCreateTask() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async (input: Parameters<typeof taskflowApi.createTask>[0]) => {
      await token();
      return taskflowApi.createTask(input);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateTask() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string;
      input: Parameters<typeof taskflowApi.updateTask>[1];
    }) => {
      await token();
      return taskflowApi.updateTask(id, input);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteTask() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async (id: string) => {
      await token();
      return taskflowApi.deleteTask(id);
    },
    onSuccess: invalidate,
  });
}

export function useAddChecklistItem() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({ taskId, label }: { taskId: string; label: string }) => {
      await token();
      return taskflowApi.addChecklistItem(taskId, label);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateChecklistItem() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({
      id,
      input,
    }: {
      id: string;
      input: { label?: string; completed?: boolean; commitSha?: string };
    }) => {
      await token();
      return taskflowApi.updateChecklistItem(id, input);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteChecklistItem() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async (id: string) => {
      await token();
      return taskflowApi.deleteChecklistItem(id);
    },
    onSuccess: invalidate,
  });
}

export function useReorderChecklist() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({ taskId, ids }: { taskId: string; ids: string[] }) => {
      await token();
      return taskflowApi.reorderChecklist(taskId, ids);
    },
    onSuccess: invalidate,
  });
}

export function useSetTaskLabels() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({ taskId, labelIds }: { taskId: string; labelIds: string[] }) => {
      await token();
      return taskflowApi.setTaskLabels(taskId, labelIds);
    },
    onSuccess: invalidate,
  });
}

export function useSetTaskAssignees() {
  const token = useToken();
  const invalidate = useInvalidateWorkspace();
  return useMutation({
    mutationFn: async ({ taskId, userIds }: { taskId: string; userIds: string[] }) => {
      await token();
      return taskflowApi.setTaskAssignees(taskId, userIds);
    },
    onSuccess: invalidate,
  });
}

export function useCreateComment() {
  const token = useToken();
  const client = useQueryClient();
  return useMutation({
    mutationFn: async ({ taskId, body }: { taskId: string; body: string }) => {
      await token();
      return taskflowApi.createComment(taskId, body);
    },
    onSuccess: (_data, variables) => {
      void client.invalidateQueries({ queryKey: commentsKey(variables.taskId) });
      void client.invalidateQueries({ queryKey: workspaceKey });
    },
  });
}

export type { UseMutationResult };
