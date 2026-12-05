import { useCallback } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useSessionStore } from "@/stores/session-store";
import type { NotificationFilter } from "@/types/notification";
import type { UserQuery } from "./collab-api";
import {
  prefetchRouteData,
  preloadRouteModule,
  routeKeyForPath,
  shouldPrefetch,
  type RouteKey,
  type RoutePrefetchIntent,
} from "./prefetch";

/**
 * Router-facing intent prefetching. The state-core `prefetch` module owns the
 * page-module registry, query warming, and network guards; this module only
 * turns a link target into an intent and applies the guards once so every
 * trigger (link intent, programmatic navigation, command menu) behaves the same.
 */
export interface RouteIntentExtras {
  notificationFilter?: NotificationFilter;
  usersQuery?: UserQuery;
}

const BOARD_TASK_IDS = /^\/boards\/([^/]+)(?:\/tasks\/([^/]+))?$/;

/** Strip search/hash so callers can pass a full href. */
export function pathnameForHref(href: string): string {
  return href.split(/[?#]/)[0] || "/";
}

/** Board and task ids recovered from the URL, for scoped query warming. */
export function routeIdsForPath(pathname: string): { boardId?: string; taskId?: string } {
  const match = BOARD_TASK_IDS.exec(pathname.replace(/\/+$/, ""));
  if (!match) return {};
  return { boardId: match[1], ...(match[2] ? { taskId: match[2] } : {}) };
}

export function routeIntentForPath(
  pathname: string,
  userId: string | null,
  extras?: RouteIntentExtras,
): RoutePrefetchIntent | null {
  const route = routeKeyForPath(pathname);
  if (!route) return null;
  return { route, userId, ...routeIdsForPath(pathname), ...extras };
}

/**
 * Warm the destination chunk and its data for a route the user is about to
 * open. Safe to call on every pointer event: warming dedupes downstream.
 */
export function prefetchRouteHref(
  queryClient: QueryClient,
  userId: string | null,
  href: string,
  extras?: RouteIntentExtras,
): void {
  if (!userId || !shouldPrefetch()) return;
  const pathname = pathnameForHref(href);
  const intent = routeIntentForPath(pathname, userId, extras);
  if (!intent || NEVER_PREFETCH.has(intent.route)) return;
  void preloadRouteModule(intent.route).catch(() => {});
  void prefetchRouteData(queryClient, intent);
}

/** Routes every session can reach; warmed while the browser is idle. */
const CORE_ROUTES: readonly RouteKey[] = ["boards", "my-tasks", "inbox", "profile"];

/**
 * Privileged/heavy destinations never worth speculative traffic: admin needs
 * permission checks server side, and the comments/attachment surfaces are
 * lazily mounted on their own. Boot preload for the current URL is separate and
 * still applies.
 */
const NEVER_PREFETCH: ReadonlySet<RouteKey> = new Set<RouteKey>(["admin-users"]);

/**
 * Warm the core page chunks during an idle slot. Data is not prefetched here:
 * the shell already renders the workspace and speculative API calls on an idle
 * page are not worth the bytes. Callers schedule this (scheduleIdle).
 */
export function warmCoreRouteModules(currentPathname?: string): void {
  if (!shouldPrefetch()) return;
  const current = currentPathname ? routeKeyForPath(pathnameForHref(currentPathname)) : null;
  for (const route of CORE_ROUTES) {
    if (route === current) continue;
    void preloadRouteModule(route).catch(() => {});
  }
}

/** Prefetch callback bound to the active query client and signed-in user. */
export function useRoutePrefetch(): (href: string, extras?: RouteIntentExtras) => void {
  const queryClient = useQueryClient();
  const userId = useSessionStore((state) => state.userId);

  return useCallback(
    (href: string, extras?: RouteIntentExtras) => {
      prefetchRouteHref(queryClient, userId, href, extras);
    },
    [queryClient, userId],
  );
}
