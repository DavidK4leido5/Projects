import { FileX2 } from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

/**
 * Route-level skeleton for the task page. Mirrors the real layout closely enough
 * that the swap is calm: desktop action row, editable title, progress card,
 * checklist column and the 280px metadata sidebar.
 */
export function TaskPageSkeleton() {
  return (
    <div
      className="flex min-h-full flex-col pt-[calc(3rem+env(safe-area-inset-top))] lg:pt-0"
      aria-busy="true"
      aria-label="Loading task"
    >
      <div className="fixed inset-x-0 top-0 z-30 flex h-12 items-center gap-2 border-b border-border/60 bg-background/95 px-2 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <Skeleton className="size-7 rounded-md" />
        <Skeleton className="h-3.5 w-40" />
        <Skeleton className="ml-auto h-5 w-16 rounded-md" />
      </div>
      <div className="hidden items-center justify-between border-b border-border/60 py-2.5 lg:flex">
        <Skeleton className="h-3.5 w-36" />
        <div className="flex items-center gap-2">
          <Skeleton className="h-7 w-28 rounded-lg" />
          <Skeleton className="size-7 rounded-lg" />
          <Skeleton className="size-7 rounded-lg" />
        </div>
      </div>

      <div className="flex-1 space-y-5 pt-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-2/3 max-w-md" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-[148px] w-full rounded-xl" />
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
          <div className="space-y-3">
            <Skeleton className="h-4 w-24" />
            {[0, 1, 2, 3].map((key) => (
              <Skeleton key={key} className="h-9 w-full rounded-md" />
            ))}
          </div>
          <Skeleton className="hidden h-56 w-full rounded-xl lg:block" />
        </div>
      </div>
    </div>
  );
}

interface TaskUnavailableProps {
  boardId?: string;
  boardName?: string;
  /** Board URL with filters, so Back restores the filtered board view. */
  boardHref?: string;
}

/**
 * A task missing from the fully loaded workspace is gone, not loading. Keep the
 * route shell intact and offer a way out; never bounce a notification click
 * into a retry loop or an error toast.
 */
export function TaskUnavailable({ boardId, boardName, boardHref }: TaskUnavailableProps) {
  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center px-4 py-12 text-center">
      <span className="mb-3 flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <FileX2 className="size-4" aria-hidden="true" />
      </span>
      <h1 className="text-[15px] font-semibold tracking-tight">This task isn't available</h1>
      <p className="mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
        It may have been deleted, or you may no longer have access to its board.
      </p>
      <div className="mt-4 flex items-center gap-2">
        {boardId ? (
          <Link
            href={boardHref ?? `/boards/${boardId}`}
            className={cn(buttonVariants({ size: "sm" }), "gap-1.5")}
          >
            Back to {boardName ?? "board"}
          </Link>
        ) : null}
        <Link
          href="/boards"
          className={cn(buttonVariants({ variant: "outline", size: "sm" }), "gap-1.5")}
        >
          All boards
        </Link>
        <Link
          href="/inbox"
          className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "text-muted-foreground")}
        >
          Inbox
        </Link>
      </div>
    </div>
  );
}
