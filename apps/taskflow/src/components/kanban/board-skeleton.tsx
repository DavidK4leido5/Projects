import { Skeleton } from "@/components/ui/skeleton";

export function TaskCardSkeleton() {
  return (
    <div className="rounded-lg border border-border/70 bg-card p-3">
      <Skeleton className="h-3.5 w-4/5" />
      <Skeleton className="mt-1.5 h-3 w-3/5" />
      <Skeleton className="mt-3 h-1 w-full" />
      <div className="mt-3 flex items-center gap-1.5">
        <Skeleton className="h-5 w-14 rounded-md" />
        <Skeleton className="h-5 w-12 rounded-md" />
        <Skeleton className="ml-auto size-6 rounded-full" />
      </div>
    </div>
  );
}

export function BoardSkeleton() {
  return (
    <div
      className="flex min-h-0 flex-1 gap-3 overflow-hidden"
      aria-busy="true"
      aria-label="Loading board"
    >
      {Array.from({ length: 5 }).map((_, column) => (
        <div
          key={column}
          className="flex w-[300px] shrink-0 flex-col gap-2 rounded-xl bg-muted/50 p-2.5"
        >
          <div className="flex items-center gap-2 px-1 py-1">
            <Skeleton className="size-3.5 rounded-full" />
            <Skeleton className="h-3.5 w-20" />
            <Skeleton className="ml-auto size-4" />
          </div>
          {Array.from({ length: column === 4 ? 1 : 3 }).map((__, card) => (
            <TaskCardSkeleton key={card} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function ListSkeleton() {
  return (
    <div className="flex flex-col gap-2" aria-busy="true" aria-label="Loading tasks">
      {Array.from({ length: 6 }).map((_, row) => (
        <div key={row} className="flex h-9 items-center gap-2 border-b border-border/60 px-2">
          <Skeleton className="size-3.5 rounded-full" />
          <Skeleton className="h-3.5 w-52" />
          <Skeleton className="ml-auto h-3 w-16" />
        </div>
      ))}
    </div>
  );
}
