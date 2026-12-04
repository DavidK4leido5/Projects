import {
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { setAuthSession } from "@/lib/api";
import { useSession } from "@/lib/auth-store";
import { workspaceKey } from "@/hooks/use-workspace";
import {
  addBoardMember,
  createComment,
  createTaskAttachment,
  deleteAttachment,
  deleteComment,
  fetchBoardMemberCandidates,
  fetchBoardMembers,
  fetchBoardMembersPage,
  fetchTaskAttachments,
  fetchTaskThread,
  fetchWorkspaceMembers,
  fetchWorkspaceMembersPage,
  markTaskRead,
  removeBoardMember,
  unwatchTask,
  updateComment,
  updateWorkspaceMember,
  setUserBoards,
  uploadAttachmentFile,
  watchTask,
  type AddBoardMemberInput,
  type AttachmentDescriptor,
  type AttachmentUploadContext,
} from "@/lib/collab-api";
import type {
  Attachment,
  BoardMembership,
  CommentThread,
  CreateCommentInput,
  Profile,
  TaskComment,
  UpdateCommentInput,
} from "@/types/collab";

export const threadKey = (taskId: string, userId: string) => ["thread", taskId, userId] as const;

export const taskAttachmentsKey = (taskId: string, userId: string) =>
  ["task-attachments", taskId, userId] as const;

export const boardMembersKey = (boardId: string, userId: string) =>
  ["board-members", boardId, userId] as const;

export const workspaceMembersKey = (userId: string) => ["workspace-members", userId] as const;

function useRequiredSession() {
  const session = useSession();
  if (!session) throw new Error("Your session has expired. Sign in again.");
  return session;
}

function useThreadInvalidator() {
  const client = useQueryClient();
  return useCallback(
    (taskId: string) => {
      void client.invalidateQueries({ queryKey: ["thread", taskId] });
      void client.invalidateQueries({ queryKey: ["comments", taskId] });
      void client.invalidateQueries({ queryKey: workspaceKey });
    },
    [client],
  );
}

export function useTaskThread(taskId: string): CommentThread {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: threadKey(taskId, session.user.id),
    queryFn: async () => {
      setAuthSession(session);
      return fetchTaskThread(taskId);
    },
    staleTime: 15_000,
  });
  return data;
}

export function useTaskAttachments(taskId: string): Attachment[] {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: taskAttachmentsKey(taskId, session.user.id),
    queryFn: async () => {
      setAuthSession(session);
      return fetchTaskAttachments(taskId);
    },
    staleTime: 15_000,
  });
  return data;
}

export function useBoardMembers(boardId: string): BoardMembership[] {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: boardMembersKey(boardId, session.user.id),
    queryFn: async () => {
      setAuthSession(session);
      return fetchBoardMembers(boardId);
    },
    staleTime: 60_000,
  });
  return data;
}

export function useWorkspaceMembers(): Profile[] {
  const session = useRequiredSession();
  const { data } = useSuspenseQuery({
    queryKey: workspaceMembersKey(session.user.id),
    queryFn: async () => {
      setAuthSession(session);
      return fetchWorkspaceMembers();
    },
    staleTime: 5 * 60_000,
  });
  return data;
}

export function useInfiniteWorkspaceMembers(search: string) {
  const session = useRequiredSession();
  return useInfiniteQuery({
    queryKey: [...workspaceMembersKey(session.user.id), "page", search] as const,
    queryFn: async ({ pageParam }) => {
      setAuthSession(session);
      return fetchWorkspaceMembersPage(search, pageParam);
    },
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30_000,
  });
}

export function useInfiniteBoardMembers(boardId: string, search: string) {
  const session = useRequiredSession();
  return useInfiniteQuery({
    queryKey: [...boardMembersKey(boardId, session.user.id), "page", search] as const,
    queryFn: async ({ pageParam }) => {
      setAuthSession(session);
      return fetchBoardMembersPage(boardId, search, pageParam);
    },
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30_000,
  });
}

export function useInfiniteBoardMemberCandidates(boardId: string, search: string) {
  const session = useRequiredSession();
  return useInfiniteQuery({
    queryKey: [...boardMembersKey(boardId, session.user.id), "candidates", search] as const,
    queryFn: async ({ pageParam }) => {
      setAuthSession(session);
      return fetchBoardMemberCandidates(boardId, search, pageParam);
    },
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (last) => (last.hasMore ? last.page + 1 : undefined),
    staleTime: 30_000,
  });
}

export function useCreateComment() {
  const session = useRequiredSession();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId,
      input,
    }: {
      taskId: string;
      input: CreateCommentInput;
    }): Promise<TaskComment> => {
      setAuthSession(session);
      const result = await createComment(taskId, input);
      return result.comment;
    },
    onSuccess: (_comment, variables) => invalidate(variables.taskId),
  });
}

export function useUpdateComment() {
  const session = useRequiredSession();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({
      commentId,
      input,
    }: {
      taskId: string;
      commentId: string;
      input: UpdateCommentInput;
    }): Promise<TaskComment> => {
      setAuthSession(session);
      const result = await updateComment(commentId, input);
      return result.comment;
    },
    onSuccess: (_comment, variables) => invalidate(variables.taskId),
  });
}

export function useDeleteComment() {
  const session = useRequiredSession();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId: _taskId,
      commentId,
    }: {
      taskId: string;
      commentId: string;
    }): Promise<void> => {
      setAuthSession(session);
      await deleteComment(commentId);
    },
    onSuccess: (_result, variables) => invalidate(variables.taskId),
  });
}

export function useMarkTaskRead() {
  const session = useRequiredSession();
  const client = useQueryClient();

  return useMutation({
    mutationFn: async (taskId: string): Promise<{ lastReadAt: string }> => {
      setAuthSession(session);
      return markTaskRead(taskId);
    },
    onSuccess: (result, taskId) => {
      client.setQueryData(
        threadKey(taskId, session.user.id),
        (thread: CommentThread | undefined) =>
          thread ? { ...thread, lastReadAt: result.lastReadAt } : thread,
      );
    },
  });
}

export function useWatchTask() {
  const session = useRequiredSession();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async (taskId: string): Promise<void> => {
      setAuthSession(session);
      await watchTask(taskId);
    },
    onSuccess: (_result, taskId) => invalidate(taskId),
  });
}

export function useUnwatchTask() {
  const session = useRequiredSession();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async (taskId: string): Promise<void> => {
      setAuthSession(session);
      await unwatchTask(taskId);
    },
    onSuccess: (_result, taskId) => invalidate(taskId),
  });
}

function useAttachmentInvalidator() {
  const client = useQueryClient();
  return useCallback(
    (taskId: string) => {
      void client.invalidateQueries({ queryKey: ["task-attachments", taskId] });
      void client.invalidateQueries({ queryKey: ["thread", taskId] });
      void client.invalidateQueries({ queryKey: workspaceKey });
    },
    [client],
  );
}

export function useAddTaskAttachment() {
  const session = useRequiredSession();
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId,
      descriptor,
    }: {
      taskId: string;
      descriptor: AttachmentDescriptor;
    }): Promise<Attachment> => {
      setAuthSession(session);
      return createTaskAttachment(taskId, descriptor);
    },
    onSuccess: (_attachment, variables) => invalidate(variables.taskId),
  });
}

export function useDeleteAttachment() {
  const session = useRequiredSession();
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId: _taskId,
      attachmentId,
    }: {
      taskId: string;
      attachmentId: string;
    }): Promise<void> => {
      setAuthSession(session);
      await deleteAttachment(attachmentId);
    },
    onSuccess: (_result, variables) => invalidate(variables.taskId),
  });
}

function useBoardMemberInvalidator() {
  const client = useQueryClient();
  return useCallback(
    (boardId: string) => {
      void client.invalidateQueries({ queryKey: ["board-members", boardId] });
      void client.invalidateQueries({ queryKey: workspaceKey });
    },
    [client],
  );
}

export function useAddBoardMember() {
  const session = useRequiredSession();
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({
      boardId,
      input,
    }: {
      boardId: string;
      input: AddBoardMemberInput;
    }): Promise<BoardMembership> => {
      setAuthSession(session);
      return addBoardMember(boardId, input);
    },
    onSuccess: (_member, variables) => invalidate(variables.boardId),
  });
}

export function useRemoveBoardMember() {
  const session = useRequiredSession();
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({ boardId, userId }: { boardId: string; userId: string }): Promise<void> => {
      setAuthSession(session);
      await removeBoardMember(boardId, userId);
    },
    onSuccess: (_result, variables) => invalidate(variables.boardId),
  });
}

function useWorkspaceMemberInvalidator() {
  const client = useQueryClient();
  return useCallback(() => {
    void client.invalidateQueries({ queryKey: ["workspace-members"] });
    void client.invalidateQueries({ queryKey: ["users"] });
    void client.invalidateQueries({ queryKey: workspaceKey });
  }, [client]);
}

export function useSetUserBoards() {
  const session = useRequiredSession();
  const client = useQueryClient();

  return useMutation({
    mutationFn: async ({ userId, boardIds }: { userId: string; boardIds: string[] }) => {
      setAuthSession(session);
      return setUserBoards(userId, boardIds);
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ["users"] });
      void client.invalidateQueries({ queryKey: ["workspace-members"] });
      void client.invalidateQueries({ queryKey: workspaceKey });
    },
  });
}

export function useUpdateWorkspaceMember() {
  const session = useRequiredSession();
  const invalidate = useWorkspaceMemberInvalidator();

  return useMutation({
    mutationFn: async ({
      userId,
      role,
    }: {
      userId: string;
      role: Profile["role"];
    }): Promise<Profile> => {
      setAuthSession(session);
      return updateWorkspaceMember(userId, role);
    },
    onSuccess: invalidate,
  });
}

export function useAttachmentUploader() {
  const session = useRequiredSession();
  const [pending, setPending] = useState(0);

  const upload = useCallback(
    async (file: File, context: AttachmentUploadContext): Promise<AttachmentDescriptor> => {
      setAuthSession(session);
      setPending((count) => count + 1);
      try {
        return await uploadAttachmentFile(context, file);
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [session],
  );

  const uploadFiles = useCallback(
    async (files: File[], context: AttachmentUploadContext): Promise<AttachmentDescriptor[]> => {
      setAuthSession(session);
      setPending((count) => count + files.length);
      try {
        return await Promise.all(files.map((file) => uploadAttachmentFile(context, file)));
      } finally {
        setPending((count) => Math.max(0, count - files.length));
      }
    },
    [session],
  );

  return {
    upload,
    uploadFiles,
    isUploading: pending > 0,
    pendingCount: pending,
  };
}

export { attachmentUrlKey, useAttachmentUrl } from "./use-attachment-url";
