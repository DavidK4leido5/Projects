import { Suspense, useEffect } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useWorkspace } from "@/hooks/use-workspace";
import { useCommentsUiStore } from "@/stores/comments-ui-store";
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

export function CommentsDrawer() {
  const openTaskId = useCommentsUiStore((state) => state.openTaskId);
  const close = useCommentsUiStore((state) => state.close);
  const setSearch = useCommentsUiStore((state) => state.setSearch);
  const clearReply = useCommentsUiStore((state) => state.clearReply);
  const setNewMessagesCount = useCommentsUiStore((state) => state.setNewMessagesCount);

  useEffect(() => {
    if (!openTaskId) return;
    setSearch("");
    clearReply();
    setNewMessagesCount(0);
  }, [clearReply, openTaskId, setNewMessagesCount, setSearch]);
  const { tasks } = useWorkspace();
  const task = openTaskId ? tasks.find((item) => item.id === openTaskId) : undefined;

  if (!task) return null;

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
        className="w-full gap-0 border-l-border/70 bg-background p-0 sm:max-w-[440px]"
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Comments</SheetTitle>
          <SheetDescription>Comments and activity for {task.title}</SheetDescription>
        </SheetHeader>
        <Suspense fallback={<CommentsPanelSkeleton />}>
          <CommentsPanel key={task.id} task={task} />
        </Suspense>
      </SheetContent>
    </Sheet>
  );
}
