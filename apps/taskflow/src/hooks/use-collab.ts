import {
  useInfiniteQuery,
  useMutation,
  useQueryClient,
  useSuspenseQuery,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import {
  addBoardMember,
  createComment,
  createTaskAttachment,
  deleteAttachment,
  deleteComment,
  markTaskRead,
  type MarkTaskReadResult,
  removeBoardMember,
  unwatchTask,
  updateComment,
  uploadAttachmentFile,
  watchTask,
  type AddBoardMemberInput,
  type AttachmentDescriptor,
  type AttachmentUploadContext,
  type BoardMemberPage,
  type MemberPage,
} from "@/lib/collab-api";
import { commentSeqById, maxLiveCommentSeq } from "@/lib/collab-utils";
import type { WorkspaceData } from "@/lib/mappers";
import {
  invalidateBoardMembers,
  invalidateTaskAttachments,
  invalidateThread,
  invalidateWorkspace,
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
import type { Member } from "@/types/task";
import type {
  Attachment,
  BoardMembership,
  CommentThread,
  CommentWatcher,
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

/* ------------------------------------------------------------------ */
/* Optimistic writes                                                   */
/* ------------------------------------------------------------------ */

/**
 * Every collaboration mutation lands in the TanStack cache before the request
 * starts and reconciles when it returns. Temp ids mark rows the server has not
 * confirmed yet; UI call sites use isOptimisticId to hide id-only actions.
 */
export const OPTIMISTIC_COMMENT_PREFIX = "optimistic-comment-";
export const OPTIMISTIC_ATTACHMENT_PREFIX = "optimistic-attachment-";

export function isOptimisticId(id: string): boolean {
  return id.startsWith(OPTIMISTIC_COMMENT_PREFIX) || id.startsWith(OPTIMISTIC_ATTACHMENT_PREFIX);
}

function optimisticId(prefix: string): string {
  return prefix + crypto.randomUUID();
}

let lastErrorNotice = "";
let lastErrorNoticeAt = 0;
const ERROR_NOTICE_DEDUPE_MS = 1500;

/**
 * One toast per failed mutation. 401 and 403 stay owned by the shared
 * MutationCache so permission failures keep their single central message.
 */
function notifyMutationError(error: unknown, fallback: string): void {
  if (error instanceof ApiError && (error.status === 401 || error.status === 403)) return;
  const message = error instanceof Error && error.message ? error.message : fallback;
  const now = Date.now();
  if (message === lastErrorNotice && now - lastErrorNoticeAt < ERROR_NOTICE_DEDUPE_MS) return;
  lastErrorNotice = message;
  lastErrorNoticeAt = now;
  toast.error(message);
}

interface Actor {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
}

function workspaceProfile(
  client: QueryClient,
  userId: string,
  memberId: string,
): Profile | undefined {
  const workspace = client.getQueryData<WorkspaceData>(queryKeys.workspace(userId));
  if (!workspace) return undefined;
  if (workspace.currentUser.id === memberId) return workspace.currentUser;
  return workspace.members.find((member) => member.id === memberId);
}

function currentActor(client: QueryClient, userId: string): Actor {
  const profile = workspaceProfile(client, userId, userId);
  if (!profile) return { id: userId, name: "You", email: "" };
  return { id: profile.id, name: profile.name, email: profile.email, avatarUrl: profile.avatarUrl };
}

function findMember(client: QueryClient, userId: string, memberId: string): Member | undefined {
  const profile = workspaceProfile(client, userId, memberId);
  return profile ? { id: profile.id, name: profile.name, avatarUrl: profile.avatarUrl } : undefined;
}

/** Flip one task's unread flag in the workspace cache without a refetch. */
function setTaskUnreadComments(
  client: QueryClient,
  userId: string,
  taskId: string,
  hasUnread: boolean | undefined,
): void {
  client.setQueryData<WorkspaceData>(queryKeys.workspace(userId), (workspace) => {
    if (!workspace) return workspace;
    const index = workspace.tasks.findIndex((task) => task.id === taskId);
    if (index < 0 || workspace.tasks[index].hasUnreadComments === hasUnread) return workspace;
    const tasks = workspace.tasks.slice();
    tasks[index] = { ...tasks[index], hasUnreadComments: hasUnread };
    return { ...workspace, tasks };
  });
}

/* ------------------------------------------------------------------ */
/* Comment cache helpers                                               */
/* ------------------------------------------------------------------ */

type CommentTransform = (comment: TaskComment) => TaskComment | null;

function transformComments(
  comments: TaskComment[],
  commentId: string,
  transform: CommentTransform,
): TaskComment[] | undefined {
  for (let index = 0; index < comments.length; index += 1) {
    const comment = comments[index];
    if (comment.id === commentId) {
      const next = transform(comment);
      const result = comments.slice();
      if (next) result[index] = next;
      else result.splice(index, 1);
      return result;
    }
    const replies = transformComments(comment.replies, commentId, transform);
    if (replies) {
      const result = comments.slice();
      result[index] = { ...comment, replies };
      return result;
    }
  }
  return undefined;
}

function patchThreadComment(
  thread: CommentThread,
  commentId: string,
  transform: CommentTransform,
): CommentThread | undefined {
  const comments = transformComments(thread.comments, commentId, transform);
  return comments ? { ...thread, comments } : undefined;
}

function replaceThreadComment(
  thread: CommentThread,
  commentId: string,
  replacement: TaskComment,
): CommentThread | undefined {
  return patchThreadComment(thread, commentId, () => replacement);
}

function findThreadComment(thread: CommentThread, commentId: string): TaskComment | undefined {
  for (const comment of thread.comments) {
    if (comment.id === commentId) return comment;
    const reply = comment.replies.find((item) => item.id === commentId);
    if (reply) return reply;
  }
  return undefined;
}

function appendThreadComment(thread: CommentThread, comment: TaskComment): CommentThread {
  if (comment.parentId) {
    const parentIndex = thread.comments.findIndex((item) => item.id === comment.parentId);
    if (parentIndex >= 0) {
      const comments = thread.comments.slice();
      const parent = comments[parentIndex];
      comments[parentIndex] = { ...parent, replies: [...parent.replies, comment] };
      return { ...thread, comments };
    }
  }
  return { ...thread, comments: [...thread.comments, comment] };
}

interface RemovedComment {
  comment: TaskComment;
  index: number;
  tombstoned: boolean;
}

/**
 * Mirrors the API's soft delete: a comment with replies stays as a tombstone so
 * its thread does not disappear, and every deleted comment becomes a tombstone
 * once the server refetches. A leaf comment is removed locally for instant UI.
 */
function deleteCommentFromThread(
  thread: CommentThread,
  commentId: string,
): { thread: CommentThread; removed?: RemovedComment } {
  const topIndex = thread.comments.findIndex((comment) => comment.id === commentId);
  if (topIndex >= 0) {
    const comment = thread.comments[topIndex];
    const comments = thread.comments.slice();
    if (comment.replies.length > 0) {
      comments[topIndex] = {
        ...comment,
        bodyHtml: "",
        plainText: "",
        attachments: [],
        deletedAt: new Date().toISOString(),
      };
      return {
        thread: { ...thread, comments },
        removed: { comment, index: topIndex, tombstoned: true },
      };
    }
    comments.splice(topIndex, 1);
    return {
      thread: { ...thread, comments },
      removed: { comment, index: topIndex, tombstoned: false },
    };
  }

  for (let index = 0; index < thread.comments.length; index += 1) {
    const parent = thread.comments[index];
    const replyIndex = parent.replies.findIndex((reply) => reply.id === commentId);
    if (replyIndex < 0) continue;
    const comment = parent.replies[replyIndex];
    const replies = parent.replies.slice();
    replies[replyIndex] = {
      ...comment,
      bodyHtml: "",
      plainText: "",
      attachments: [],
      deletedAt: new Date().toISOString(),
    };
    const comments = thread.comments.slice();
    comments[index] = { ...parent, replies };
    return {
      thread: { ...thread, comments },
      removed: { comment, index: replyIndex, tombstoned: true },
    };
  }

  return { thread };
}

function restoreDeletedComment(thread: CommentThread, removed: RemovedComment): CommentThread {
  // A refetch can already have restored the comment while the request was in
  // flight, so replace instead of inserting a second copy.
  if (findThreadComment(thread, removed.comment.id)) {
    return replaceThreadComment(thread, removed.comment.id, removed.comment) ?? thread;
  }
  const comments = thread.comments.slice();
  comments.splice(Math.min(removed.index, comments.length), 0, removed.comment);
  return { ...thread, comments };
}

function applyCommentUpdate(
  client: QueryClient,
  userId: string,
  comment: TaskComment,
  input: UpdateCommentInput,
): TaskComment {
  const now = new Date().toISOString();
  const next: TaskComment = { ...comment };
  if (input.bodyHtml !== undefined) {
    next.bodyHtml = input.bodyHtml;
    next.editedAt = now;
    next.updatedAt = now;
  }
  if (input.plainText !== undefined) {
    next.plainText = input.plainText;
    next.updatedAt = now;
  }
  if (input.pinned !== undefined) {
    next.pinned = input.pinned;
    next.updatedAt = now;
  }
  if (input.resolved !== undefined) {
    next.resolved = input.resolved;
    next.updatedAt = now;
    if (input.resolved) {
      next.resolvedAt = now;
      next.resolvedByName = currentActor(client, userId).name;
    } else {
      next.resolvedAt = undefined;
      next.resolvedByName = undefined;
    }
  }
  if (input.assigneeId !== undefined) {
    next.updatedAt = now;
    next.assignee = input.assigneeId
      ? (findMember(client, userId, input.assigneeId) ?? { id: input.assigneeId, name: "Member" })
      : undefined;
  }
  return next;
}

function optimisticAttachment(
  actor: Actor,
  taskId: string,
  descriptor: AttachmentDescriptor,
  now: string,
  commentId?: string,
): Attachment {
  return {
    id: optimisticId(OPTIMISTIC_ATTACHMENT_PREFIX),
    taskId,
    commentId,
    fileName: descriptor.fileName,
    mimeType: descriptor.mimeType,
    sizeBytes: descriptor.sizeBytes,
    storagePath: descriptor.storagePath,
    width: descriptor.width,
    height: descriptor.height,
    durationSec: descriptor.durationSec,
    uploadedBy: actor.id,
    uploadedByName: actor.name,
    createdAt: now,
  };
}

function optimisticComment(
  client: QueryClient,
  userId: string,
  taskId: string,
  input: CreateCommentInput,
  actor: Actor,
  now: string,
): TaskComment {
  const id = optimisticId(OPTIMISTIC_COMMENT_PREFIX);
  const assignee = input.assigneeId ? findMember(client, userId, input.assigneeId) : undefined;
  const mentions: Member[] = [];
  for (const mentionId of input.mentionIds ?? []) {
    const member = findMember(client, userId, mentionId);
    if (member) mentions.push(member);
  }
  return {
    id,
    taskId,
    // Unconfirmed rows never count as unread and never anchor a read cursor;
    // the server assigns the real seq when it answers.
    seq: 0,
    parentId: input.parentId,
    kind: input.kind ?? "comment",
    title: input.title,
    bodyHtml: input.bodyHtml,
    plainText: input.plainText,
    authorId: actor.id,
    authorName: actor.name,
    authorEmail: actor.email,
    authorAvatarUrl: actor.avatarUrl,
    mentions,
    attachments: (input.attachments ?? []).map((descriptor) =>
      optimisticAttachment(actor, taskId, descriptor, now, id),
    ),
    assignee,
    resolved: false,
    pinned: false,
    createdAt: now,
    updatedAt: now,
    replies: [],
  };
}

function addThreadWatcher(thread: CommentThread, actor: Actor): CommentThread {
  if (thread.watchers.some((watcher) => watcher.userId === actor.id)) {
    return thread.watching ? thread : { ...thread, watching: true };
  }
  const watcher: CommentWatcher = {
    userId: actor.id,
    email: actor.email,
    name: actor.name,
    avatarUrl: actor.avatarUrl,
  };
  return { ...thread, watching: true, watchers: [...thread.watchers, watcher] };
}

function removeThreadWatcher(thread: CommentThread, watcherId: string): CommentThread {
  return {
    ...thread,
    watching: false,
    watchers: thread.watchers.filter((watcher) => watcher.userId !== watcherId),
  };
}

/* ------------------------------------------------------------------ */
/* Board member cache helpers                                          */
/* ------------------------------------------------------------------ */

type BoardMemberPages = InfiniteData<BoardMemberPage>;
type CandidatePages = InfiniteData<MemberPage>;
type QuerySnapshot<T> = Array<[QueryKey, T | undefined]>;

function boardMemberPagesKey(boardId: string, userId: string) {
  return [...queryKeys.boardMembers(boardId, userId), "page"] as const;
}

function boardMemberCandidatesKey(boardId: string, userId: string) {
  return [...queryKeys.boardMembers(boardId, userId), "candidates"] as const;
}

function sortMembers<T extends { name: string; email: string }>(members: T[]): T[] {
  return [...members].sort(
    (a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email),
  );
}

function upsertBoardMember(members: BoardMembership[], member: BoardMembership): BoardMembership[] {
  if (members.some((item) => item.userId === member.userId)) {
    return members.map((item) => (item.userId === member.userId ? member : item));
  }
  return sortMembers([...members, member]);
}

function addBoardMemberToCaches(
  client: QueryClient,
  boardId: string,
  userId: string,
  member: BoardMembership,
): void {
  client.setQueryData<BoardMembership[]>(queryKeys.boardMembers(boardId, userId), (current) =>
    current ? upsertBoardMember(current, member) : current,
  );
  client.setQueriesData<BoardMemberPages>(
    { queryKey: boardMemberPagesKey(boardId, userId) },
    (current) => {
      if (
        !current ||
        current.pages.some((page) => page.members.some((item) => item.userId === member.userId))
      ) {
        return current;
      }
      return {
        ...current,
        pages: current.pages.map((page, index) => ({
          ...page,
          total: page.total + 1,
          members: index === 0 ? upsertBoardMember(page.members, member) : page.members,
        })),
      };
    },
  );
}

function removeBoardMemberFromCaches(
  client: QueryClient,
  boardId: string,
  userId: string,
  memberUserId: string,
): void {
  client.setQueryData<BoardMembership[]>(queryKeys.boardMembers(boardId, userId), (current) =>
    current ? current.filter((item) => item.userId !== memberUserId) : current,
  );
  client.setQueriesData<BoardMemberPages>(
    { queryKey: boardMemberPagesKey(boardId, userId) },
    (current) => {
      if (
        !current ||
        !current.pages.some((page) => page.members.some((item) => item.userId === memberUserId))
      ) {
        return current;
      }
      return {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          total: Math.max(0, page.total - 1),
          members: page.members.filter((item) => item.userId !== memberUserId),
        })),
      };
    },
  );
}

function reconcileBoardMember(
  client: QueryClient,
  boardId: string,
  userId: string,
  member: BoardMembership,
): void {
  client.setQueryData<BoardMembership[]>(queryKeys.boardMembers(boardId, userId), (current) =>
    current ? upsertBoardMember(current, member) : current,
  );
  client.setQueriesData<BoardMemberPages>(
    { queryKey: boardMemberPagesKey(boardId, userId) },
    (current) => {
      if (
        !current ||
        !current.pages.some((page) => page.members.some((item) => item.userId === member.userId))
      ) {
        return current;
      }
      return {
        ...current,
        pages: current.pages.map((page) => ({
          ...page,
          members: page.members.map((item) => (item.userId === member.userId ? member : item)),
        })),
      };
    },
  );
}

function findBoardMember(
  client: QueryClient,
  boardId: string,
  userId: string,
  memberUserId: string,
): BoardMembership | undefined {
  const exact = client.getQueryData<BoardMembership[]>(queryKeys.boardMembers(boardId, userId));
  const fromExact = exact?.find((member) => member.userId === memberUserId);
  if (fromExact) return fromExact;
  for (const [, data] of client.getQueriesData<BoardMemberPages>({
    queryKey: boardMemberPagesKey(boardId, userId),
  })) {
    const match = data?.pages
      .flatMap((page) => page.members)
      .find((member) => member.userId === memberUserId);
    if (match) return match;
  }
  return undefined;
}

function findCachedProfile(
  client: QueryClient,
  userId: string,
  boardId: string,
  memberId: string,
): Profile | undefined {
  const direct = workspaceProfile(client, userId, memberId);
  if (direct) return direct;
  for (const [, data] of client.getQueriesData<CandidatePages>({
    queryKey: boardMemberCandidatesKey(boardId, userId),
  })) {
    const match = data?.pages
      .flatMap((page) => page.members)
      .find((member) => member.id === memberId);
    if (match) return match;
  }
  const workspaceMembers = client.getQueryData<Profile[]>(queryKeys.workspaceMembers(userId));
  return workspaceMembers?.find((member) => member.id === memberId);
}

function removeCandidateFromCaches(
  client: QueryClient,
  boardId: string,
  userId: string,
  candidateId: string,
): QuerySnapshot<CandidatePages> {
  const snapshots = client.getQueriesData<CandidatePages>({
    queryKey: boardMemberCandidatesKey(boardId, userId),
  });
  for (const [key, data] of snapshots) {
    if (
      !data ||
      !data.pages.some((page) => page.members.some((member) => member.id === candidateId))
    ) {
      continue;
    }
    client.setQueryData<CandidatePages>(key, {
      ...data,
      pages: data.pages.map((page) => ({
        ...page,
        total: Math.max(0, page.total - 1),
        members: page.members.filter((member) => member.id !== candidateId),
      })),
    });
  }
  return snapshots;
}

function addCandidateToCaches(
  client: QueryClient,
  boardId: string,
  userId: string,
  profile: Profile,
): QuerySnapshot<CandidatePages> {
  const snapshots = client.getQueriesData<CandidatePages>({
    queryKey: boardMemberCandidatesKey(boardId, userId),
  });
  for (const [key, data] of snapshots) {
    if (!data) continue;
    const search =
      typeof key[key.length - 1] === "string"
        ? String(key[key.length - 1])
            .trim()
            .toLowerCase()
        : "";
    const matches =
      !search ||
      profile.name.toLowerCase().includes(search) ||
      profile.email.toLowerCase().includes(search);
    if (
      !matches ||
      data.pages.some((page) => page.members.some((member) => member.id === profile.id))
    ) {
      continue;
    }
    client.setQueryData<CandidatePages>(key, {
      ...data,
      pages: data.pages.map((page, index) => ({
        ...page,
        total: page.total + 1,
        members: index === 0 ? sortMembers([...page.members, profile]) : page.members,
      })),
    });
  }
  return snapshots;
}

function restoreSnapshots<T>(client: QueryClient, snapshots: QuerySnapshot<T>): void {
  for (const [key, data] of snapshots) {
    client.setQueryData(key, data);
  }
}

/* ------------------------------------------------------------------ */
/* Invalidators and reads                                              */
/* ------------------------------------------------------------------ */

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

/* ------------------------------------------------------------------ */
/* Comments                                                            */
/* ------------------------------------------------------------------ */

export function useCreateComment() {
  const client = useQueryClient();
  const userId = useSessionUserId();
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
    onMutate: async ({ taskId, input }) => {
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      const key = queryKeys.thread(taskId, userId);
      const actor = currentActor(client, userId);
      const comment = optimisticComment(
        client,
        userId,
        taskId,
        input,
        actor,
        new Date().toISOString(),
      );
      client.setQueryData<CommentThread>(key, (thread) =>
        thread ? appendThreadComment(thread, comment) : thread,
      );
      return { commentId: comment.id };
    },
    onSuccess: (comment, variables, context) => {
      const tempId = context?.commentId;
      client.setQueryData<CommentThread>(queryKeys.thread(variables.taskId, userId), (thread) => {
        if (!thread || !tempId) return thread;
        return replaceThreadComment(thread, tempId, comment) ?? thread;
      });
    },
    onError: (error, variables, context) => {
      const tempId = context?.commentId;
      if (tempId) {
        client.setQueryData<CommentThread>(queryKeys.thread(variables.taskId, userId), (thread) => {
          if (!thread) return thread;
          return patchThreadComment(thread, tempId, () => null) ?? thread;
        });
      }
      invalidate(variables.taskId);
      notifyMutationError(error, "Could not send the comment");
    },
  });
}

export function useUpdateComment() {
  const client = useQueryClient();
  const userId = useSessionUserId();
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
    onMutate: async ({ taskId, commentId, input }) => {
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      const key = queryKeys.thread(taskId, userId);
      const thread = client.getQueryData<CommentThread>(key);
      const previous = thread ? findThreadComment(thread, commentId) : undefined;
      if (previous) {
        const optimistic = applyCommentUpdate(client, userId, previous, input);
        client.setQueryData<CommentThread>(
          key,
          (current) => (current && replaceThreadComment(current, commentId, optimistic)) ?? current,
        );
      }
      return { previous };
    },
    onSuccess: (comment, variables) => {
      client.setQueryData<CommentThread>(queryKeys.thread(variables.taskId, userId), (thread) => {
        if (!thread) return thread;
        const existing = findThreadComment(thread, variables.commentId);
        const replies = existing?.replies ?? [];
        const reconciled = replies.length > 0 ? { ...comment, replies } : comment;
        return replaceThreadComment(thread, variables.commentId, reconciled) ?? thread;
      });
    },
    onError: (error, variables, context) => {
      const previous = context?.previous;
      if (previous) {
        client.setQueryData<CommentThread>(
          queryKeys.thread(variables.taskId, userId),
          (thread) =>
            (thread && replaceThreadComment(thread, variables.commentId, previous)) ?? thread,
        );
      }
      invalidate(variables.taskId);
      notifyMutationError(error, "Could not update the comment");
    },
  });
}

export function useDeleteComment() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: async ({ commentId }: { taskId: string; commentId: string }): Promise<void> => {
      await deleteComment(commentId);
    },
    onMutate: async ({ taskId, commentId }) => {
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      let removed: RemovedComment | undefined;
      client.setQueryData<CommentThread>(queryKeys.thread(taskId, userId), (thread) => {
        if (!thread) return thread;
        const result = deleteCommentFromThread(thread, commentId);
        removed = result.removed;
        return result.thread;
      });
      return { removed };
    },

    onError: (error, variables, context) => {
      const removed = context?.removed;
      if (removed) {
        client.setQueryData<CommentThread>(queryKeys.thread(variables.taskId, userId), (thread) =>
          thread ? restoreDeletedComment(thread, removed) : thread,
        );
      }
      invalidate(variables.taskId);
      notifyMutationError(error, "Could not delete the comment");
    },
  });
}

export interface MarkTaskReadInput {
  taskId: string;
  /** Last comment the reader actually saw; omitted marks the latest. */
  lastCommentId?: string;
}

/**
 * Advances the read cursor optimistically: the thread moves to the target
 * comment's seq (or the newest seq when the target is unknown) and the task's
 * unread flag clears in the workspace cache. The server response replaces the
 * cursor; a failure restores both caches exactly as they were.
 */
export function useMarkTaskRead() {
  const userId = useSessionUserId();
  const client = useQueryClient();

  return useMutation({
    mutationFn: ({ taskId, lastCommentId }: MarkTaskReadInput): Promise<MarkTaskReadResult> =>
      markTaskRead(taskId, lastCommentId),
    onMutate: async ({ taskId, lastCommentId }) => {
      const key = queryKeys.thread(taskId, userId);
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      await client.cancelQueries({ queryKey: queryKeys.workspace(userId) });
      const previous = client.getQueryData<CommentThread>(key);
      const previousUnread = client
        .getQueryData<WorkspaceData>(queryKeys.workspace(userId))
        ?.tasks.find((task) => task.id === taskId)?.hasUnreadComments;
      const targetSeq = previous
        ? (commentSeqById(previous.comments, lastCommentId) ?? maxLiveCommentSeq(previous.comments))
        : undefined;
      // The server cursor only moves forward; never let an older anchor regress it.
      const optimisticSeq =
        targetSeq !== undefined
          ? Math.max(previous?.lastReadSeq ?? 0, targetSeq)
          : previous?.lastReadSeq;
      const readAt = new Date().toISOString();
      client.setQueryData<CommentThread>(key, (thread) =>
        thread
          ? {
              ...thread,
              lastReadAt: readAt,
              ...(optimisticSeq !== undefined ? { lastReadSeq: optimisticSeq } : {}),
            }
          : thread,
      );
      setTaskUnreadComments(client, userId, taskId, false);
      return { previous, previousUnread, key };
    },
    onSuccess: (result, { taskId }, context) => {
      const key = context?.key ?? queryKeys.thread(taskId, userId);
      const current = client.getQueryData<CommentThread>(key);
      const latestSeq = current ? maxLiveCommentSeq(current.comments) : undefined;
      // A comment can land while this read is in flight. Only clear the task
      // flag when the stored cursor actually covers the thread as it is now.
      const covered = latestSeq === undefined || result.lastReadSeq >= latestSeq;
      client.setQueryData<CommentThread>(key, (thread) =>
        thread
          ? { ...thread, lastReadAt: result.lastReadAt, lastReadSeq: result.lastReadSeq }
          : thread,
      );
      if (covered) {
        setTaskUnreadComments(client, userId, taskId, false);
        return;
      }
      // Keep the unread flag and let the workspace refetch reconcile it.
      setTaskUnreadComments(client, userId, taskId, true);
      invalidateWorkspace(client);
    },
    onError: (_error, { taskId }, context) => {
      if (context) {
        if (context.previous) client.setQueryData(context.key, context.previous);
        setTaskUnreadComments(client, userId, taskId, context.previousUnread);
      }
      // A refetch may have landed while the request was in flight; let the
      // server state win over the restored snapshot.
      invalidateThread(client, taskId);
    },
  });
}

export function useWatchTask() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: (taskId: string): Promise<void> => watchTask(taskId),
    onMutate: async (taskId) => {
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      const previous = client.getQueryData<CommentThread>(queryKeys.thread(taskId, userId));
      client.setQueryData<CommentThread>(queryKeys.thread(taskId, userId), (thread) =>
        thread ? addThreadWatcher(thread, currentActor(client, userId)) : thread,
      );
      return { previous };
    },

    onError: (error, taskId, context) => {
      const previous = context?.previous;
      if (previous) {
        client.setQueryData(queryKeys.thread(taskId, userId), previous);
      }
      invalidate(taskId);
      notifyMutationError(error, "Could not follow the task");
    },
  });
}

export function useUnwatchTask() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useThreadInvalidator();

  return useMutation({
    mutationFn: (taskId: string): Promise<void> => unwatchTask(taskId),
    onMutate: async (taskId) => {
      await client.cancelQueries({ queryKey: queryKeys.threadRoot(taskId) });
      const previous = client.getQueryData<CommentThread>(queryKeys.thread(taskId, userId));
      client.setQueryData<CommentThread>(queryKeys.thread(taskId, userId), (thread) =>
        thread ? removeThreadWatcher(thread, userId) : thread,
      );
      return { previous };
    },

    onError: (error, taskId, context) => {
      const previous = context?.previous;
      if (previous) {
        client.setQueryData(queryKeys.thread(taskId, userId), previous);
      }
      invalidate(taskId);
      notifyMutationError(error, "Could not unfollow the task");
    },
  });
}

/* ------------------------------------------------------------------ */
/* Attachments                                                         */
/* ------------------------------------------------------------------ */

function useAttachmentInvalidator() {
  const client = useQueryClient();
  return useCallback((taskId: string) => invalidateTaskAttachments(client, taskId), [client]);
}

export function useAddTaskAttachment() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      taskId,
      descriptor,
    }: {
      taskId: string;
      descriptor: AttachmentDescriptor;
    }): Promise<Attachment> => createTaskAttachment(taskId, descriptor),
    onMutate: async ({ taskId, descriptor }) => {
      await client.cancelQueries({ queryKey: queryKeys.taskAttachmentsRoot(taskId) });
      const attachment = optimisticAttachment(
        currentActor(client, userId),
        taskId,
        descriptor,
        new Date().toISOString(),
      );
      client.setQueryData<Attachment[]>(queryKeys.taskAttachments(taskId, userId), (current) =>
        current ? [...current, attachment] : current,
      );
      return { attachmentId: attachment.id };
    },
    onSuccess: (attachment, variables, context) => {
      const tempId = context?.attachmentId;
      client.setQueryData<Attachment[]>(
        queryKeys.taskAttachments(variables.taskId, userId),
        (current) => current?.map((item) => (item.id === tempId ? attachment : item)) ?? current,
      );
    },
    onError: (error, variables, context) => {
      const tempId = context?.attachmentId;
      if (tempId) {
        client.setQueryData<Attachment[]>(
          queryKeys.taskAttachments(variables.taskId, userId),
          (current) => current?.filter((item) => item.id !== tempId) ?? current,
        );
      }
      invalidate(variables.taskId);
      notifyMutationError(error, "Could not save the attachment");
    },
  });
}

export function useDeleteAttachment() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useAttachmentInvalidator();

  return useMutation({
    mutationFn: async ({
      attachmentId,
    }: {
      taskId: string;
      attachmentId: string;
    }): Promise<void> => {
      await deleteAttachment(attachmentId);
    },
    onMutate: async ({ taskId, attachmentId }) => {
      await client.cancelQueries({ queryKey: queryKeys.taskAttachmentsRoot(taskId) });
      let removed: { index: number; attachment: Attachment } | undefined;
      client.setQueryData<Attachment[]>(queryKeys.taskAttachments(taskId, userId), (current) => {
        if (!current) return current;
        const index = current.findIndex((item) => item.id === attachmentId);
        if (index < 0) return current;
        removed = { index, attachment: current[index] };
        return current.filter((item) => item.id !== attachmentId);
      });
      return { removed };
    },
    onError: (error, variables, context) => {
      const removed = context?.removed;
      if (removed) {
        client.setQueryData<Attachment[]>(
          queryKeys.taskAttachments(variables.taskId, userId),
          (current) => {
            if (!current || current.some((item) => item.id === removed.attachment.id)) {
              return current;
            }
            const next = current.slice();
            next.splice(Math.min(removed.index, next.length), 0, removed.attachment);
            return next;
          },
        );
      }
      invalidate(variables.taskId);
      notifyMutationError(error, "Could not delete the attachment");
    },
  });
}

/* ------------------------------------------------------------------ */
/* Board members                                                       */
/* ------------------------------------------------------------------ */

function useBoardMemberInvalidator() {
  const client = useQueryClient();
  return useCallback((boardId: string) => invalidateBoardMembers(client, boardId), [client]);
}

export function useAddBoardMember() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({
      boardId,
      input,
    }: {
      boardId: string;
      input: AddBoardMemberInput;
    }): Promise<BoardMembership> => addBoardMember(boardId, input),
    onMutate: async ({ boardId, input }) => {
      await client.cancelQueries({ queryKey: queryKeys.boardMembersRoot(boardId) });
      const wasPresent = Boolean(findBoardMember(client, boardId, userId, input.userId));
      const profile = findCachedProfile(client, userId, boardId, input.userId);
      const member: BoardMembership = profile
        ? {
            userId: profile.id,
            email: profile.email,
            name: profile.name,
            avatarUrl: profile.avatarUrl,
            role: profile.role,
            isActive: profile.isActive,
            addedAt: new Date().toISOString(),
          }
        : {
            userId: input.userId,
            email: "",
            name: "New member",
            role: "USER",
            isActive: true,
            addedAt: new Date().toISOString(),
          };
      addBoardMemberToCaches(client, boardId, userId, member);
      const candidates = removeCandidateFromCaches(client, boardId, userId, input.userId);
      return { candidateSnapshots: candidates, wasPresent };
    },
    onSuccess: (member, variables) => {
      reconcileBoardMember(client, variables.boardId, userId, member);
    },
    onError: (error, variables, context) => {
      if (context && !context.wasPresent) {
        removeBoardMemberFromCaches(client, variables.boardId, userId, variables.input.userId);
      }
      if (context) {
        restoreSnapshots(client, context.candidateSnapshots);
      }
      invalidate(variables.boardId);
      notifyMutationError(error, "Could not add the member");
    },
  });
}

export function useRemoveBoardMember() {
  const client = useQueryClient();
  const userId = useSessionUserId();
  const invalidate = useBoardMemberInvalidator();

  return useMutation({
    mutationFn: async ({ boardId, userId: memberUserId }: { boardId: string; userId: string }) => {
      await removeBoardMember(boardId, memberUserId);
    },
    onMutate: async ({ boardId, userId: memberUserId }) => {
      await client.cancelQueries({ queryKey: queryKeys.boardMembersRoot(boardId) });
      const exact = client.getQueryData<BoardMembership[]>(queryKeys.boardMembers(boardId, userId));
      const pagesSnapshot = client.getQueriesData<BoardMemberPages>({
        queryKey: boardMemberPagesKey(boardId, userId),
      });
      const membership = findBoardMember(client, boardId, userId, memberUserId);
      const candidates = membership
        ? addCandidateToCaches(client, boardId, userId, {
            id: membership.userId,
            email: membership.email,
            name: membership.name,
            avatarUrl: membership.avatarUrl,
            role: membership.role,
            isActive: membership.isActive,
          })
        : [];
      removeBoardMemberFromCaches(client, boardId, userId, memberUserId);
      return { exact, pagesSnapshot, candidates };
    },

    onError: (error, variables, context) => {
      if (context) {
        if (context.exact) {
          client.setQueryData(queryKeys.boardMembers(variables.boardId, userId), context.exact);
        }
        restoreSnapshots(client, context.pagesSnapshot);
        restoreSnapshots(client, context.candidates);
      }
      invalidate(variables.boardId);
      notifyMutationError(error, "Could not remove the member");
    },
  });
}

/* ------------------------------------------------------------------ */
/* Workspace members                                                   */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* Attachment uploader                                                 */
/* ------------------------------------------------------------------ */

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
