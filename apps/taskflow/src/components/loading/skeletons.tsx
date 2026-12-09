import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { InboxRowsSkeleton } from "./inbox-rows-skeleton";

/**
 * Loading placeholders. Two families:
 * - BootSkeleton: full shell chrome, used while the session/workspace boots
 *   before the router can mount.
 * - Route*Skeleton: destination-shaped bodies handed to NavigationPending so a
 *   slow navigation shows the page it is about to become.
 * Per-page card primitives live with their feature (kanban BoardSkeleton,
 * TaskPageSkeleton); these compose them.
 */

function GridOf({ count, className }: { count: number; className: string }) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {Array.from({ length: count }).map((_, index) => (
        <Skeleton key={index} className={className} />
      ))}
    </div>
  );
}

/** Session + workspace boot: sidebar, top bar, and a boards-shaped body. */
export function BootSkeleton() {
  return (
    <div
      className="flex min-h-svh bg-muted"
      role="status"
      aria-busy="true"
      aria-label="Loading Taskflow"
    >
      <aside
        className="hidden w-60 shrink-0 border-r border-border/60 p-3 lg:block"
        aria-hidden="true"
      >
        <div className="flex items-center gap-2 px-1">
          <Skeleton className="size-7 rounded-lg" />
          <div className="min-w-0 flex-1 space-y-1">
            <Skeleton className="h-2.5 w-20" />
            <Skeleton className="h-2 w-24" />
          </div>
        </div>
        <Skeleton className="mt-3 h-8 w-full rounded-lg" />
        <Skeleton className="mt-4 h-2 w-14" />
        <Skeleton className="mt-2 h-7 w-full rounded-md" />
        <Skeleton className="mt-1.5 h-7 w-full rounded-md" />
        <Skeleton className="mt-1.5 h-7 w-4/5 rounded-md" />
        <Skeleton className="mt-6 h-2 w-16" />
        <Skeleton className="mt-2 h-7 w-full rounded-md" />
        <Skeleton className="mt-1.5 h-7 w-3/5 rounded-md" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col lg:my-2 lg:mr-2 lg:h-[calc(100svh-1rem)] lg:overflow-hidden lg:rounded-xl lg:border lg:border-border/80 lg:bg-card">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-border/70 px-4">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="ml-auto h-8 w-32 rounded-lg" />
          <Skeleton className="size-8 rounded-lg" />
        </div>
        <div className="flex-1 p-4 lg:p-5">
          <div className="mx-auto w-full max-w-[1440px] space-y-4">
            <Skeleton className="h-7 w-40" />
            <Skeleton className="h-3 w-64" />
            <Skeleton className="h-9 w-full max-w-xl rounded-lg" />
            <GridOf count={6} className="h-36 rounded-xl" />
          </div>
        </div>
      </div>
    </div>
  );
}

function RouteBody({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div
      className="flex w-full flex-1 flex-col gap-4 py-1"
      aria-busy="true"
      aria-label={`Loading ${label}`}
    >
      {children}
    </div>
  );
}

export function BoardsGridSkeleton() {
  return (
    <RouteBody label="boards">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-32" />
          <Skeleton className="h-3 w-52" />
        </div>
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-8 w-56 rounded-lg" />
        <Skeleton className="h-8 w-24 rounded-lg" />
        <Skeleton className="h-8 w-24 rounded-lg" />
        <Skeleton className="ml-auto h-8 w-20 rounded-lg" />
      </div>
      <GridOf count={6} className="h-36 rounded-xl" />
    </RouteBody>
  );
}

const INBOX_FILTER_LABELS = ["All", "Unread", "Assigned", "Mentions", "Comments", "Updates"];

/**
 * Route-level inbox placeholder. It renders the real header and filter strip so
 * the swap to InboxPage keeps the same frame, then uses the same row skeleton
 * the page uses while notifications load.
 */
export function InboxSkeleton() {
  return (
    <section
      className="flex w-full flex-1 flex-col gap-4 lg:min-h-0"
      aria-busy="true"
      aria-label="Loading inbox"
    >
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-[18px] leading-tight font-semibold text-foreground">
            Inbox
          </h1>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Mentions, comments, task updates, and board invites land here.
          </p>
        </div>
        <Skeleton className="h-8 w-28 rounded-md" />
      </header>

      <div className="-mx-3 flex gap-1.5 overflow-hidden px-3 pb-1 sm:mx-0 sm:px-0">
        {INBOX_FILTER_LABELS.map((label, index) => (
          <span
            key={label}
            className={`inline-flex h-8 shrink-0 items-center rounded-full px-3 text-xs font-medium whitespace-nowrap ${
              index === 0 ? "bg-foreground text-background" : "text-muted-foreground"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-hidden">
        <InboxRowsSkeleton />
      </div>
    </section>
  );
}
export function MyTasksSkeleton() {
  return (
    <RouteBody label="tasks">
      <div className="space-y-2">
        <Skeleton className="h-3 w-56" />
      </div>
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-[74px] rounded-xl" />
        ))}
      </div>
      <div className="flex flex-col gap-1">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex h-12 items-center gap-3 rounded-lg border border-border/60 bg-background px-3"
          >
            <Skeleton className="size-3.5 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-1">
              <Skeleton className="h-3 w-1/2 max-w-72" />
              <Skeleton className="h-2.5 w-24" />
            </div>
            <Skeleton className="h-5 w-16 shrink-0 rounded-full" />
          </div>
        ))}
      </div>
    </RouteBody>
  );
}

export function ProfileSkeleton() {
  return (
    <RouteBody label="profile">
      <Skeleton className="h-3 w-48" />
      <div className="flex items-center gap-3 rounded-xl border border-border/70 bg-background p-4">
        <Skeleton className="size-10 shrink-0 rounded-full" />
        <div className="space-y-1.5">
          <Skeleton className="h-3.5 w-32" />
          <Skeleton className="h-2.5 w-24" />
        </div>
        <Skeleton className="ml-auto h-5 w-16 rounded-full" />
      </div>
      <div className="rounded-xl border border-border/70 bg-background">
        {Array.from({ length: 3 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0"
          >
            <div className="space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-2.5 w-44" />
            </div>
            <Skeleton className="h-7 w-16 rounded-lg" />
          </div>
        ))}
      </div>
    </RouteBody>
  );
}

export function AdminUsersSkeleton() {
  return (
    <RouteBody label="users">
      <div className="flex items-end justify-between gap-3">
        <div className="space-y-2">
          <Skeleton className="h-6 w-36" />
          <Skeleton className="h-3 w-56" />
        </div>
        <Skeleton className="h-8 w-28 rounded-lg" />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Skeleton className="h-8 w-52 rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
        <Skeleton className="h-8 w-32 rounded-lg" />
      </div>
      <div className="overflow-hidden rounded-xl border border-border/70 bg-background">
        {Array.from({ length: 6 }).map((_, index) => (
          <div
            key={index}
            className="flex items-center gap-3 border-b border-border/60 px-4 py-3 last:border-b-0"
          >
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <Skeleton className="h-3 w-40" />
            <Skeleton className="ml-auto h-5 w-20 rounded-full" />
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
        ))}
      </div>
      <div className="flex items-center justify-between">
        <Skeleton className="h-2.5 w-28" />
        <div className="flex gap-1.5">
          <Skeleton className="h-7 w-16 rounded-md" />
          <Skeleton className="h-7 w-12 rounded-md" />
        </div>
      </div>
    </RouteBody>
  );
}
