import type { ReactElement } from "react";
import { BoardSkeleton } from "@/components/kanban/board-skeleton";
import { TaskPageSkeleton } from "@/components/task/task-page-states";
import { routeSkeletonKindForPath, type RouteSkeletonKind } from "@/lib/route-skeletons";
import { Skeleton } from "@/components/ui/skeleton";
import {
  AdminUsersSkeleton,
  BoardsGridSkeleton,
  InboxSkeleton,
  MyTasksSkeleton,
  ProfileSkeleton,
} from "./skeletons";

/**
 * Skeleton registry for in-flight navigations. Reuses the feature skeletons
 * already used by the pages (kanban board, task detail) and adds the shapes
 * that only the route layer needs. A null match means "keep the current page",
 * which is what very fast and unknown-path navigations should do.
 */

function BoardRouteSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" aria-busy="true" aria-label="Loading board">
      <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-2.5">
        <div className="flex items-center gap-2">
          <Skeleton className="size-7 rounded-md" />
          <div className="space-y-1.5">
            <Skeleton className="h-3.5 w-36" />
            <Skeleton className="h-2.5 w-24" />
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <Skeleton className="h-7 w-24 rounded-lg" />
          <Skeleton className="size-7 rounded-lg" />
          <Skeleton className="size-7 rounded-lg" />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <Skeleton className="h-7 w-48 rounded-lg" />
        <Skeleton className="h-7 w-20 rounded-lg" />
        <Skeleton className="h-7 w-20 rounded-lg" />
        <Skeleton className="ml-auto h-7 w-24 rounded-lg" />
      </div>
      <BoardSkeleton />
    </div>
  );
}

const RENDERERS: Record<RouteSkeletonKind, () => ReactElement> = {
  boards: BoardsGridSkeleton,
  board: BoardRouteSkeleton,
  task: TaskPageSkeleton,
  inbox: InboxSkeleton,
  "my-tasks": MyTasksSkeleton,
  profile: ProfileSkeleton,
  "admin-users": AdminUsersSkeleton,
};

export function RouteSkeleton({ pathname }: { pathname: string }) {
  const kind = routeSkeletonKindForPath(pathname);
  if (!kind) return null;
  const SkeletonBody = RENDERERS[kind];
  return <SkeletonBody />;
}
