import { infiniteQueryOptions, keepPreviousData, queryOptions } from "@tanstack/react-query";
import type { NotificationFilter } from "@/types/notification";
import { taskflowApi } from "./api";
import {
  createSignedAttachmentUrl,
  fetchBoardMemberCandidates,
  fetchBoardMembers,
  fetchBoardMembersPage,
  fetchTaskAttachments,
  fetchTaskThread,
  fetchUsers,
  fetchWorkspaceMembers,
  fetchWorkspaceMembersPage,
  type UserQuery,
} from "./collab-api";
import { mapWorkspace, type WorkspaceData } from "./mappers";
import { fetchNotificationsPage, fetchUnreadNotificationCount } from "./notifications";

/**
 * Canonical query keys. Every user-scoped family is rooted at the userId so a
 * sign-out, identity switch, or reset can drop exactly one user's cache.
 */
export const queryKeys = {
  workspaceRoot: ["workspace"] as const,
  workspace: (userId: string) => ["workspace", userId] as const,

  threadRoot: (taskId: string) => ["thread", taskId] as const,
  thread: (taskId: string, userId: string) => ["thread", taskId, userId] as const,

  taskAttachments: (taskId: string, userId: string) =>
    ["task-attachments", taskId, userId] as const,
  taskAttachmentsRoot: (taskId: string) => ["task-attachments", taskId] as const,

  boardMembersRoot: (boardId: string) => ["board-members", boardId] as const,
  boardMembers: (boardId: string, userId: string) => ["board-members", boardId, userId] as const,

  workspaceMembers: (userId: string) => ["workspace-members", userId] as const,
  workspaceMembersRoot: ["workspace-members"] as const,

  usersRoot: ["users"] as const,
  users: (userId: string, query: UserQuery) => ["users", userId, query] as const,

  notificationsRoot: ["notifications"] as const,
  notifications: (userId: string) => ["notifications", userId] as const,
  notificationsFeed: (userId: string, filter: NotificationFilter) =>
    ["notifications", userId, "feed", filter] as const,
  unreadNotificationCount: (userId: string) => ["notifications", userId, "unread"] as const,

  attachmentUrl: (storagePath: string, userId: string) =>
    ["attachment-url", storagePath, userId] as const,
  attachmentUrlRoot: ["attachment-url"] as const,
};

/** Shared option factories. Hooks and prefetch both consume these. */
export const workspaceQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.workspace(userId),
    queryFn: async (): Promise<WorkspaceData> => mapWorkspace(await taskflowApi.bootstrap()),
    staleTime: 30_000,
  });

export const threadQueryOptions = (taskId: string, userId: string) =>
  queryOptions({
    queryKey: queryKeys.thread(taskId, userId),
    queryFn: () => fetchTaskThread(taskId),
    staleTime: 15_000,
  });

export const taskAttachmentsQueryOptions = (taskId: string, userId: string) =>
  queryOptions({
    queryKey: queryKeys.taskAttachments(taskId, userId),
    queryFn: () => fetchTaskAttachments(taskId),
    staleTime: 15_000,
  });

export const boardMembersQueryOptions = (boardId: string, userId: string) =>
  queryOptions({
    queryKey: queryKeys.boardMembers(boardId, userId),
    queryFn: () => fetchBoardMembers(boardId),
    staleTime: 60_000,
  });

export const workspaceMembersQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.workspaceMembers(userId),
    queryFn: () => fetchWorkspaceMembers(),
    staleTime: 5 * 60_000,
  });

export const usersQueryOptions = (userId: string, query: UserQuery) =>
  queryOptions({
    queryKey: queryKeys.users(userId, query),
    queryFn: () => fetchUsers(query),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    throwOnError: false,
  });

export const unreadNotificationCountQueryOptions = (userId: string) =>
  queryOptions({
    queryKey: queryKeys.unreadNotificationCount(userId),
    queryFn: () => fetchUnreadNotificationCount(userId),
    staleTime: 30_000,
    throwOnError: false,
  });

export const notificationsFeedQueryOptions = (userId: string, filter: NotificationFilter) =>
  infiniteQueryOptions({
    queryKey: queryKeys.notificationsFeed(userId, filter),
    queryFn: ({ pageParam }) => fetchNotificationsPage(userId, filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 15_000,
    throwOnError: false,
  });

export const workspaceMembersPageQueryOptions = (userId: string, search: string) =>
  infiniteQueryOptions({
    queryKey: [...queryKeys.workspaceMembers(userId), "page", search] as const,
    queryFn: ({ pageParam }) => fetchWorkspaceMembersPage(search, pageParam),
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 30_000,
  });

export const boardMembersPageQueryOptions = (boardId: string, userId: string, search: string) =>
  infiniteQueryOptions({
    queryKey: [...queryKeys.boardMembers(boardId, userId), "page", search] as const,
    queryFn: ({ pageParam }) => fetchBoardMembersPage(boardId, search, pageParam),
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 30_000,
  });

export const boardMemberCandidatesQueryOptions = (
  boardId: string,
  userId: string,
  search: string,
) =>
  infiniteQueryOptions({
    queryKey: [...queryKeys.boardMembers(boardId, userId), "candidates", search] as const,
    queryFn: ({ pageParam }) => fetchBoardMemberCandidates(boardId, search, pageParam),
    initialPageParam: 1,
    placeholderData: keepPreviousData,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 30_000,
  });

export const attachmentUrlQueryOptions = (storagePath: string, userId: string) =>
  queryOptions({
    queryKey: queryKeys.attachmentUrl(storagePath, userId),
    queryFn: () => createSignedAttachmentUrl(storagePath),
    staleTime: 50 * 60_000,
    gcTime: 60 * 60_000,
  });

/** Legacy aliases kept so existing imports keep working while call sites migrate. */
export const workspaceKey = queryKeys.workspaceRoot;
export const usersKey = queryKeys.usersRoot;
export const threadKey = queryKeys.thread;
export const taskAttachmentsKey = queryKeys.taskAttachments;
export const boardMembersKey = queryKeys.boardMembers;
export const workspaceMembersKey = queryKeys.workspaceMembers;
export const attachmentUrlKey = queryKeys.attachmentUrl;

export const notificationKeys = {
  root: queryKeys.notificationsRoot,
  feeds: queryKeys.notifications,
  feed: queryKeys.notificationsFeed,
  unread: queryKeys.unreadNotificationCount,
};
