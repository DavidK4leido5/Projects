import { Skeleton } from "@/components/ui/skeleton";

export function WorkspaceSkeleton() {
  return (
    <div className="flex min-h-svh bg-muted">
      <div className="hidden w-60 border-r border-border/60 p-3 lg:block">
        <Skeleton className="mb-3 h-8 w-full" />
        <Skeleton className="mb-2 h-7 w-4/5" />
        <Skeleton className="mb-2 h-7 w-3/5" />
        <Skeleton className="mt-8 h-3 w-16" />
        <Skeleton className="mt-3 h-7 w-full" />
        <Skeleton className="mt-2 h-7 w-4/5" />
      </div>
      <div className="flex flex-1 flex-col gap-4 p-4 lg:p-5">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, index) => (
            <Skeleton key={index} className="h-48 rounded-xl" />
          ))}
        </div>
      </div>
    </div>
  );
}

export function PageSkeleton() {
  return (
    <div
      className="mx-auto flex w-full max-w-[1320px] flex-col gap-4 py-2"
      role="status"
      aria-label="Loading page"
    >
      <Skeleton className="h-7 w-36" />
      <Skeleton className="h-3 w-64" />
      <div className="mt-2 grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {Array.from({ length: 6 }).map((_, index) => (
          <Skeleton key={index} className="h-52 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function BoardPageSkeleton() {
  return (
    <div
      className="flex h-full min-h-[520px] gap-3 overflow-hidden"
      role="status"
      aria-label="Loading board"
    >
      {Array.from({ length: 5 }).map((_, column) => (
        <div
          key={column}
          className="flex w-[286px] shrink-0 flex-col gap-2 rounded-xl bg-muted/50 p-2"
        >
          <Skeleton className="h-7 w-32" />
          {Array.from({ length: 3 }).map((_, card) => (
            <Skeleton key={card} className="h-28 rounded-lg" />
          ))}
        </div>
      ))}
    </div>
  );
}
