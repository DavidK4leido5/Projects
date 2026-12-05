import { routeKeyForPath, type RouteKey } from "./prefetch";

/**
 * Destination-shaped skeletons for in-flight navigations. The skeleton is
 * matched from the URL rather than the route handle so the shell can render it
 * before the destination route module (and its component) has loaded.
 *
 * Keyed by the same route registry the prefetcher uses, so a skeleton and its
 * chunk can never disagree about which page is arriving.
 */
export type RouteSkeletonKind = RouteKey;

export const ROUTE_SKELETON_KINDS: readonly RouteSkeletonKind[] = [
  "boards",
  "board",
  "task",
  "inbox",
  "my-tasks",
  "profile",
  "admin-users",
];

/** Pathname -> skeleton kind. Null means "no registered shape" (keep current UI). */
export function routeSkeletonKindForPath(pathname: string): RouteSkeletonKind | null {
  return routeKeyForPath(pathname);
}
