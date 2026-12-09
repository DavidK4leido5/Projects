import { Skeleton } from "@/components/ui/skeleton";

/** Shared inbox rows placeholder used by both the route skeleton and the page. */
export function InboxRowsSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-1.5" role="status" aria-label="Loading notifications">
      {Array.from({ length: rows }).map((_, index) => (
        <div
          key={index}
          className="flex items-start gap-3 rounded-xl border border-border/60 bg-background px-3 py-3"
        >
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-1.5">
            <Skeleton className="h-3 w-1/2 max-w-64" />
            <Skeleton className="h-2.5 w-1/3 max-w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}
