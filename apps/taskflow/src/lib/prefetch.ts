import type { QueryClient } from "@tanstack/react-query";
import type { NotificationFilter } from "@/types/notification";
import type { UserQuery } from "./collab-api";
import {
  boardMembersQueryOptions,
  queryKeys,
  taskAttachmentsQueryOptions,
  threadQueryOptions,
  unreadNotificationCountQueryOptions,
  usersQueryOptions,
  workspaceQueryOptions,
} from "./query-keys";

/**
 * Route prefetching. Three independent concerns:
 * 1. code: a route -> page-module loader registry (safe while pages migrate)
 * 2. data: query intent warming through the shared query option factories
 * 3. cost: Save-Data / slow-network guard, idle scheduling, dedupe
 *
 * This module is router-independent on purpose: the router agent imports the
 * loader map and calls the intent helpers; nothing here needs router hooks.
 */

export type RouteKey =
  "boards" | "board" | "task" | "inbox" | "my-tasks" | "profile" | "admin-users";

const ROUTE_PAGE_FILES: Record<RouteKey, string> = {
  boards: "../pages/boards.tsx",
  board: "../pages/board.tsx",
  task: "../pages/task.tsx",
  inbox: "../pages/inbox.tsx",
  "my-tasks": "../pages/my-tasks.tsx",
  profile: "../pages/profile.tsx",
  "admin-users": "../pages/admin-users.tsx",
};

// Vite discovers page chunks at build time. A page that does not exist yet
// simply has no loader, so this registry never breaks the router migration.
const pageModules: Record<string, () => Promise<unknown>> = import.meta.glob("../pages/*.tsx");

export function routeModuleLoader(route: RouteKey): (() => Promise<unknown>) | undefined {
  return pageModules[ROUTE_PAGE_FILES[route]];
}

export async function preloadRouteModule(route: RouteKey): Promise<void> {
  const loader = routeModuleLoader(route);
  if (!loader) return;
  await loader();
}

/** Pathname -> route key. Used by link hover/focus intent handlers. */
export function routeKeyForPath(pathname: string): RouteKey | null {
  const path = pathname.split("?")[0].replace(/\/+$/, "") || "/";
  if (path === "/" || path === "/boards") return "boards";
  if (/^\/boards\/[^/]+\/tasks\/[^/]+$/.test(path)) return "task";
  if (/^\/boards\/[^/]+$/.test(path)) return "board";
  if (path === "/my-tasks") return "my-tasks";
  if (path === "/inbox") return "inbox";
  if (path === "/profile") return "profile";
  if (path === "/admin/users") return "admin-users";
  return null;
}

/* ------------------------------------------------------------------ */
/* Network and scheduling guards                                       */
/* ------------------------------------------------------------------ */

export interface ConnectionInfo {
  saveData?: boolean;
  effectiveType?: string;
}

export function getNetworkConnection(): ConnectionInfo | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: ConnectionInfo }).connection;
}

/** Skip speculative network work on metered or 2G connections. */
export function shouldPrefetch(
  connection: ConnectionInfo | undefined = getNetworkConnection(),
): boolean {
  if (!connection) return true;
  if (connection.saveData) return false;
  const effectiveType = connection.effectiveType;
  return effectiveType !== "slow-2g" && effectiveType !== "2g";
}

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/** Run after paint when idle; returns a cancel function. */
export function scheduleIdle(callback: () => void, timeoutMs = 2_000): () => void {
  if (typeof window === "undefined") return () => {};
  const idleWindow = window as IdleWindow;
  if (typeof idleWindow.requestIdleCallback === "function") {
    const handle = idleWindow.requestIdleCallback(callback, { timeout: timeoutMs });
    return () => idleWindow.cancelIdleCallback?.(handle);
  }
  const handle = window.setTimeout(callback, 1);
  return () => window.clearTimeout(handle);
}

const inflightPrefetches = new Set<string>();

/** Collapse duplicate prefetch work for the same intent. */
export async function dedupePrefetch(id: string, run: () => Promise<void>): Promise<void> {
  if (inflightPrefetches.has(id)) return;
  inflightPrefetches.add(id);
  try {
    await run();
  } finally {
    inflightPrefetches.delete(id);
  }
}

/* ------------------------------------------------------------------ */
/* Query prefetch intent                                               */
/* ------------------------------------------------------------------ */

export interface RoutePrefetchIntent {
  route: RouteKey;
  userId: string | null;
  boardId?: string;
  taskId?: string;
  notificationFilter?: NotificationFilter;
  usersQuery?: UserQuery;
}

function intentId(intent: RoutePrefetchIntent): string {
  return JSON.stringify([intent.route, intent.userId, intent.boardId, intent.taskId]);
}

async function prefetchIntent(
  queryClient: QueryClient,
  intent: RoutePrefetchIntent,
): Promise<void> {
  const userId = intent.userId as string;

  switch (intent.route) {
    case "boards":
    case "my-tasks":
    case "profile": {
      await queryClient.prefetchQuery(workspaceQueryOptions(userId));
      return;
    }
    case "board": {
      await queryClient.prefetchQuery(workspaceQueryOptions(userId));
      if (intent.boardId) {
        await queryClient.prefetchQuery(boardMembersQueryOptions(intent.boardId, userId));
      }
      return;
    }
    case "task": {
      await queryClient.prefetchQuery(workspaceQueryOptions(userId));
      if (intent.boardId) {
        await queryClient.prefetchQuery(boardMembersQueryOptions(intent.boardId, userId));
      }
      if (intent.taskId) {
        await queryClient.prefetchQuery(threadQueryOptions(intent.taskId, userId));
        await queryClient.prefetchQuery(taskAttachmentsQueryOptions(intent.taskId, userId));
      }
      return;
    }
    case "inbox": {
      await queryClient.prefetchQuery(unreadNotificationCountQueryOptions(userId));
      return;
    }
    case "admin-users": {
      if (intent.usersQuery) {
        await queryClient.prefetchQuery(usersQueryOptions(userId, intent.usersQuery));
      }
      return;
    }
  }
}

/**
 * Warm data for a route the user is likely to open. Safe to call repeatedly:
 * dedupes in-flight work, skips signed-out users and metered connections.
 */
export async function prefetchRouteData(
  queryClient: QueryClient,
  intent: RoutePrefetchIntent,
): Promise<void> {
  if (!intent.userId || !shouldPrefetch()) return;
  await dedupePrefetch(intentId(intent), () => prefetchIntent(queryClient, intent));
}

/** Same as prefetchRouteData, deferred to an idle slot. */
export function warmRouteData(queryClient: QueryClient, intent: RoutePrefetchIntent): () => void {
  if (!intent.userId || !shouldPrefetch()) return () => {};
  return scheduleIdle(() => {
    void prefetchRouteData(queryClient, intent);
  });
}

/** Keys the prefetchers warm. Useful for debugging and tests. */
export function prefetchQueryKeys(intent: RoutePrefetchIntent): ReadonlyArray<readonly unknown[]> {
  if (!intent.userId) return [];
  const userId = intent.userId;
  switch (intent.route) {
    case "boards":
    case "my-tasks":
    case "profile":
      return [queryKeys.workspace(userId)];
    case "board":
      return [
        queryKeys.workspace(userId),
        ...(intent.boardId ? [queryKeys.boardMembers(intent.boardId, userId)] : []),
      ];
    case "task":
      return [
        queryKeys.workspace(userId),
        ...(intent.boardId ? [queryKeys.boardMembers(intent.boardId, userId)] : []),
        ...(intent.taskId
          ? [
              queryKeys.thread(intent.taskId, userId),
              queryKeys.taskAttachments(intent.taskId, userId),
            ]
          : []),
      ];
    case "inbox":
      return [queryKeys.unreadNotificationCount(userId)];
    case "admin-users":
      return intent.usersQuery ? [queryKeys.users(userId, intent.usersQuery)] : [];
  }
}
