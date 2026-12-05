import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
} from "@tanstack/react-query";
import { useCallback, useState } from "react";
import {
  addBoardMember,
  createComment,
  createTaskAttachment,
  deleteAttachment,
  deleteComment,
  markTaskRead,
  removeBoardMember,
  setUserBoards,
  unwatchTask,
  updateComment,
  updateWorkspaceMember,
  uploadAttachmentFile,
  watchTask,
  type AddBoardMemberInput,
  type AttachmentDescriptor,
  type AttachmentUploadContext,
} from "@/lib/collab-api";
import {
  invalidateBoardMembers,
  invalidateTaskAttachments,
  invalidateThread,
  invalidateUsers,
  invalidateWorkspaceMembers,
} from "@/lib/query-invalidation";
import {
  boardMemberCandidatesQueryOptions,
  boardMembersPageQueryOptions,
  boardMembersQueryOptions,
  queryKeys,
  taskAttachmentsQueryOptions,
  threadQueryOptions,
  workspaceMembersPageQueryOptions,
  workspaceMembersQueryOptions,
} from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";
import type {
  Attachment,
  BoardMembership,
  CommentThread,
  CreateCommentInput,
  Profile,
  TaskComment,
  UpdateCommentInput,
} from "@/types/collab";

export { attachmentUrlKey, useAttachmentUrl } from "./use-attachment-url";

/** Legacy key aliases. Prefer queryKeys from @/lib/query-keys. */
export const threadKey = queryKeys.thread;
export const taskAttachmentsKey = queryKeys.taskAttachments;
export const boardMembersKey = queryKeys.boardMembers;
export const workspaceMembersKey = queryKeys.workspaceMembers;

function useThreadInvalidator() {
  const client = useQueryClient();
  return useCallback((taskId: string) => invalidateThread(client, taskId), [client]);
}

export function useTaskThread(taskId: string): CommentThread {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(threadQueryOptions(taskId, userId));
  return data;
}

export function useTaskAttachments(taskId: string): Attachment[] {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(taskAttachmentsQueryOptions(taskId, userId));
  return data;
}

export function useBoardMembers(boardId: string): BoardMembership[] {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(boardMembersQueryOptions(boardId, userId));
  return data;
}

export function useWorkspaceMembers(): Profile[] {
  const userId = useSessionUserId();
  const { data } = useSuspenseQuery(workspaceMembersQueryOptions(userId));
  return data;
}

export function useInfiniteWorkspaceMembers(search: string) {
  const userId = useSessionUserId();
  return useInfiniteQuery(workspaceMembersPageQueryOptions(userId, search));
}

export function useInfiniteBoardMembers(boardId: string, search: string) {
  const userId = useSessionUserId();
  return useInfiniteQuery(boardMembersPageQueryOptions(boardId, userId, search));
}

export function useInfiniteBoardMemberCandidates(boardId: string, search: string) {
  const userId = useSessionUserId();
  return useInfiniteQuery(boardMemberCandidatesQueryOptions(boardId, userId, search));
}

export function useCreateComment() {
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId,
      input,
    }: {
      taskId: string;
      input: CreateCommentInput;
    }): Promise<TaskComment> => {
      const result = await createComment(taskId, input);
      return result.comment;
    },
    onSuccess: (_comment, variables) => invalidate(variables.taskId),
  });
}

export function useUpdateComment() {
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
      const result = await updateComment(commentId, input);
      return result.comment;
    },
    onSuccess: (_comment, variables) => invalidate(variables.taskId),
  });
}

export function useDeleteComment() {
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId: _taskId,
      commentId,
    }: {
      taskId: string;
      commentId: string;
    }): Promise<void> => {
      await deleteComment(commentId);
    },
    onSuccess: (_result, variables) => invalidate(variables.taskId),
  });
}

export function useMarkTaskRead() {
  const userId = useSessionUserId();
  const client = useQueryClient();

  return useMutation({
    mutationFn: (taskId: string): Promise<{ lastReadAt: string }> => markTaskRead(taskId),
    onSuccess: (result, taskId) => {
      client.setQueryData(queryKeys.thread(taskId, userId), (thread: CommentThread | undefined) =>
        thread ? { ...thread, lastReadAt: result.lastReadAt } : thread,
      );
    },
  });
}

export function useWatchTask() {
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: (taskId: string): Promise<void> => watchTask(taskId),
    onSuccess: (_result, taskId) => invalidate(taskId),
  });
}

export function useUnwatchTask() {
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: (taskId: string): Promise<void> => unwatchTask(taskId),
    onSuccess: (_result, taskId) => invalidate(taskId),
  });
}

function useAttachmentInvalidator() {
  const client = useQueryClient();
  return useCallback((taskId: string) => invalidateTaskAttachments(client, taskId), [client]);
}

export function useAddTaskAttachment() {
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId,
      descriptor,
    }: {
      taskId: string;
      descriptor: AttachmentDescriptor;
    }): Promise<Attachment> => createTaskAttachment(taskId, descriptor),
    onSuccess: (_attachment, variables) => invalidate(variables.taskId),
  });
}

export function useDeleteAttachment() {
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId: _taskId,
      attachmentId,
    }: {
      taskId: string;
      attachmentId: string;
    }): Promise<void> => {
      await deleteAttachment(attachmentId);
    },
    onSuccess: (_result, variables) => invalidate(variables.taskId),
  });
}

function useBoardMemberInvalidator() {
  const client = useQueryClient();
  return useCallback((boardId: string) => invalidateBoardMembers(client, boardId), [client]);
}

export function useAddBoardMember() {
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({
      boardId,
      input,
    }: {
      boardId: string;
      input: AddBoardMemberInput;
    }): Promise<BoardMembership> => addBoardMember(boardId, input),
    onSuccess: (_member, variables) => invalidate(variables.boardId),
  });
}

export function useRemoveBoardMember() {
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({ boardId, userId }: { boardId: string; userId: string }): Promise<void> => {
      await removeBoardMember(boardId, userId);
    },
    onSuccess: (_result, variables) => invalidate(variables.boardId),
  });
}

function useWorkspaceMemberInvalidator() {
  const client = useQueryClient();
  return useCallback(() => invalidateWorkspaceMembers(client), [client]);
}

export function useSetUserBoards() {
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ userId, boardIds }: { userId: string; boardIds: string[] }) =>
      setUserBoards(userId, boardIds),
    onSuccess: () => {
      invalidateUsers(client);
      invalidateWorkspaceMembers(client);
    },
  });
}

export function useUpdateWorkspaceMember() {
  const invalidate = useWorkspaceMemberInvalidator();

  return useMutation({
    mutationFn: async ({
      userId,
      role,
    }: {
      userId: string;
      role: Profile["role"];
    }): Promise<Profile> => updateWorkspaceMember(userId, role),
    onSuccess: invalidate,
  });
}

export function useAttachmentUploader() {
  const [pending, setPending] = useState(0);

  const upload = useCallback(
    async (file: File, context: AttachmentUploadContext): Promise<AttachmentDescriptor> => {
      setPending((count) => count + 1);
      try {
        return await uploadAttachmentFile(context, file);
      } finally {
        setPending((count) => Math.max(0, count - 1));
      }
    },
    [],
  );

  const uploadFiles = useCallback(
    async (files: File[], context: AttachmentUploadContext): Promise<AttachmentDescriptor[]> => {
      setPending((count) => count + files.length);
      try {
        return await Promise.all(files.map((file) => uploadAttachmentFile(context, file)));
      } finally {
        setPending((count) => Math.max(0, count - files.length));
      }
    },
    [],
  );

  return {
    upload,
    uploadFiles,
    isUploading: pending > 0,
    pendingCount: pending,
  };
}
