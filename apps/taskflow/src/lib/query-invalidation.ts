import type { QueryClient, QueryKey } from "@tanstack/react-query";
import { queryKeys } from "./query-keys";

/**
 * Semantic cache invalidation. Screens and realtime handlers describe what
 * changed; this module owns which query families must refetch. Keeping the
 * rules here stops one screen from invalidating every cache (the old 403
 * handler did exactly that and caused a refetch loop).
 */
export type InvalidationTarget =
  | "workspace"
  | "thread"
  | "taskAttachments"
  | "boardMembers"
  | "workspaceMembers"
  | "users"
  | "notifications";

/** Cache roots. Every target keeps its userId-scoped families under one root. */
export const invalidationRoots: Record<InvalidationTarget, QueryKey> = {
  workspace: queryKeys.workspaceRoot,
  thread: ["thread"],
  taskAttachments: ["task-attachments"],
  boardMembers: ["board-members"],
  workspaceMembers: queryKeys.workspaceMembersRoot,
  users: queryKeys.usersRoot,
  notifications: queryKeys.notificationsRoot,
};

/** What each kind of change must refresh. */
export const semanticInvalidationMatrix: Record<string, readonly InvalidationTarget[]> = {
  // Comments only refresh the open thread and the workspace comment counts.
  comment: ["thread", "workspace"],
  thread: ["thread", "workspace"],
  taskAttachments: ["taskAttachments", "thread", "workspace"],
  boardMembers: ["boardMembers", "workspace"],
  workspaceMembers: ["workspaceMembers", "users", "workspace"],
  users: ["users", "workspaceMembers"],
  notifications: ["notifications"],
  workspace: ["workspace"],
};

export type SemanticEvent =
  | { type: "comment" | "thread"; taskId: string }
  | { type: "taskAttachments"; taskId: string }
  | { type: "boardMembers"; boardId: string }
  | { type: "workspaceMembers" }
  | { type: "users" }
  | { type: "notifications" }
  | { type: "workspace" };

function scopedRoots(event: SemanticEvent): QueryKey[] {
  const targets = semanticInvalidationMatrix[event.type] ?? ["workspace"];
  return targets.map((target) => {
    if (target === "thread" && "taskId" in event) return queryKeys.threadRoot(event.taskId);
    if (target === "taskAttachments" && "taskId" in event) {
      return queryKeys.taskAttachmentsRoot(event.taskId);
    }
    if (target === "boardMembers" && "boardId" in event) {
      return queryKeys.boardMembersRoot(event.boardId);
    }
    return invalidationRoots[target];
  });
}

export function invalidateKeys(client: QueryClient, keys: readonly QueryKey[]): void {
  for (const queryKey of keys) {
    void client.invalidateQueries({ queryKey });
  }
}

export function invalidationKeysForEvent(event: SemanticEvent): QueryKey[] {
  return scopedRoots(event);
}

export function invalidateForEvent(client: QueryClient, event: SemanticEvent): void {
  invalidateKeys(client, invalidationKeysForEvent(event));
}

export function invalidateWorkspace(client: QueryClient): void {
  invalidateForEvent(client, { type: "workspace" });
}

/** Comment created/edited/deleted: thread + workspace counts only. */
export function invalidateThread(client: QueryClient, taskId: string): void {
  invalidateForEvent(client, { type: "comment", taskId });
}

export function invalidateTaskAttachments(client: QueryClient, taskId: string): void {
  invalidateForEvent(client, { type: "taskAttachments", taskId });
}

export function invalidateBoardMembers(client: QueryClient, boardId: string): void {
  invalidateForEvent(client, { type: "boardMembers", boardId });
}

export function invalidateWorkspaceMembers(client: QueryClient): void {
  invalidateForEvent(client, { type: "workspaceMembers" });
}

export function invalidateUsers(client: QueryClient): void {
  invalidateForEvent(client, { type: "users" });
}

export function invalidateNotifications(client: QueryClient): void {
  invalidateForEvent(client, { type: "notifications" });
}

/** Realtime reconnect: everything may have changed while the socket was down. */
export function reconnectInvalidationKeys(): QueryKey[] {
  return [
    invalidationRoots.workspace,
    invalidationRoots.thread,
    invalidationRoots.taskAttachments,
    invalidationRoots.boardMembers,
    invalidationRoots.workspaceMembers,
    invalidationRoots.users,
    invalidationRoots.notifications,
  ];
}

export function invalidateAllForReconnect(client: QueryClient): void {
  invalidateKeys(client, reconnectInvalidationKeys());
}

export interface RealtimeRow {
  task_id?: string | null;
  board_id?: string | null;
}

/**
 * Realtime table -> semantic events. The realtime provider passes the changed
 * row so task- and board-scoped families refetch without a global reset.
 */
export function semanticEventsForRealtimeChange(
  table: string,
  row?: RealtimeRow | null,
): SemanticEvent[] {
  const taskId = row?.task_id ?? undefined;
  const boardId = row?.board_id ?? undefined;

  switch (table) {
    case "comments":
    case "task_activity":
      return taskId ? [{ type: "comment", taskId }] : [{ type: "workspace" }];
    case "attachments":
      return taskId ? [{ type: "taskAttachments", taskId }] : [{ type: "workspace" }];
    case "board_members":
      return boardId ? [{ type: "boardMembers", boardId }] : [{ type: "workspace" }];
    case "workspace_members":
    case "profiles":
      return [{ type: "workspaceMembers" }];
    case "notifications":
      return [{ type: "notifications" }];
    default:
      return [{ type: "workspace" }];
  }
}

export function invalidationKeysForRealtimeChange(
  table: string,
  row?: RealtimeRow | null,
): QueryKey[] {
  return semanticEventsForRealtimeChange(table, row).flatMap(invalidationKeysForEvent);
}

export function invalidateForRealtimeChange(
  client: QueryClient,
  table: string,
  row?: RealtimeRow | null,
): void {
  invalidateKeys(client, invalidationKeysForRealtimeChange(table, row));
}
