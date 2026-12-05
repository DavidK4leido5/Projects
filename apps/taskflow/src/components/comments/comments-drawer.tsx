import { Suspense, useEffect, useRef } from "react";
import { MessageSquareWarning } from "lucide-react";
import { ErrorBoundary } from "@/components/error-boundary";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { usePermissions } from "@/hooks/use-permissions";
import { usePathname } from "@/lib/navigation";
import { useWorkspace } from "@/hooks/use-workspace";
import { ACTIONS } from "@/permissions/policy";
import { useAppStore } from "@/stores/app-store";
import "./comments.css";
import { CommentsPanel } from "./comments-panel";

function CommentsPanelSkeleton() {
  return (
    <div
      className="flex h-full min-h-0 flex-1 flex-col"
      aria-busy="true"
      aria-label="Loading comments"
    >
      <div className="border-b border-border/70 px-4 pt-3 pb-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="mt-2 h-2.5 w-32" />
      </div>
      <div className="flex-1 space-y-4 px-4 py-4">
        <Skeleton className="mx-auto h-4 w-28 rounded-full" />
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="flex gap-2.5">
            <Skeleton className="size-8 shrink-0 rounded-full" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-2.5 w-24" />
              <Skeleton className="h-3 w-full" />
              <Skeleton className="h-3 w-4/5" />
            </div>
          </div>
        ))}
      </div>
      <div className="border-t border-border/70 p-3">
        <Skeleton className="h-16 w-full rounded-lg" />
      </div>
    </div>
  );
}

/** Local fallback: a failed thread never takes the board down with it. */
function CommentsBoundaryFallback() {
  return (
    <div
      role="alert"
      className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center"
    >
      <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
        <MessageSquareWarning className="size-4" aria-hidden="true" />
      </span>
      <p className="text-[12px] font-medium">Could not load comments.</p>
      <p className="text-[11px] text-muted-foreground">
        Close this panel and try again. Your task is unchanged.
      </p>
    </div>
  );
}

export function CommentsDrawer() {
  const openTaskId = useAppStore((state) => state.comments.openTaskId);
  const close = useAppStore((state) => state.closeComments);
  const setSearch = useAppStore((state) => state.setCommentSearch);
  const clearReply = useAppStore((state) => state.clearReply);
  const setNewMessagesCount = useAppStore((state) => state.setNewMessagesCount);
  const pathname = usePathname();
  const previousPathname = useRef(pathname);

  // The drawer is scoped to the task the user opened it from; navigating away
  // closes it so the next route never inherits a stale thread.
  useEffect(() => {
    if (previousPathname.current === pathname) return;
    previousPathname.current = pathname;
    close();
  }, [close, pathname]);

  useEffect(() => {
    if (!openTaskId) return;
    setSearch("");
    clearReply();
    setNewMessagesCount(0);
  }, [clearReply, openTaskId, setNewMessagesCount, setSearch]);
  const { tasks } = useWorkspace();
  const { can } = usePermissions();
  const task = openTaskId ? tasks.find((item) => item.id === openTaskId) : undefined;

  // Personal boards (and any board the policy hides comments on) never mount the
  // drawer, so no thread, watcher, or mention query runs for them.
  if (!task || !can(ACTIONS.commentView, { boardId: task.boardId })) return null;

  return (
    <Sheet
      open
      onOpenChange={(open) => {
        if (!open) close();
      }}
    >
      <SheetContent
        side="right"
        showCloseButton={false}
        className="data-[side=right]:h-dvh data-[side=right]:w-full gap-0 border-l-border/70 bg-background p-0 data-[side=right]:border-l-0 sm:data-[side=right]:max-w-[440px] sm:data-[side=right]:border-l [&_header]:pt-[env(safe-area-inset-top)]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Comments</SheetTitle>
          <SheetDescription>Comments and activity for {task.title}</SheetDescription>
        </SheetHeader>
        <ErrorBoundary fallback={<CommentsBoundaryFallback />}>
          <Suspense fallback={<CommentsPanelSkeleton />}>
            <CommentsPanel key={task.id} task={task} />
          </Suspense>
        </ErrorBoundary>
      </SheetContent>
    </Sheet>
  );
}
