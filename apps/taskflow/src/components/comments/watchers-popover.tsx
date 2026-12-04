import { Bell, UserPlus, Users } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useWatchTask, useUnwatchTask } from "@/hooks/use-collab";
import type { CommentThread, Profile } from "@/types/collab";
import { cn } from "@/lib/utils";
import { UserAvatar } from "./user-avatar";

interface WatchersPopoverProps {
  taskId: string;
  thread: CommentThread;
  members: Profile[];
  currentUserId: string;
}

export function WatchersPopover({ taskId, thread, members, currentUserId }: WatchersPopoverProps) {
  const watch = useWatchTask();
  const unwatch = useUnwatchTask();
  const watcherIds = new Set(thread.watchers.map((watcher) => watcher.userId));
  const others = members.filter((member) => !watcherIds.has(member.id));
  const pending = watch.isPending || unwatch.isPending;

  function toggleFollow() {
    const mutation = thread.watching ? unwatch : watch;
    mutation.mutate(taskId, {
      onError: (error) => {
        toast.error(error instanceof Error ? error.message : "Could not update watcher");
      },
    });
  }

  return (
    <Popover>
      <PopoverTrigger
        aria-label={`Watchers, ${thread.watchers.length} following`}
        title="Watchers"
        className={cn(
          "relative inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
        )}
      >
        <Bell className="size-3.5" aria-hidden="true" />
        {thread.watchers.length > 0 ? (
          <span className="absolute -top-1 -right-1 flex min-w-4 items-center justify-center rounded-full bg-foreground px-1 text-[9px] leading-4 font-semibold text-background tabular-nums">
            {thread.watchers.length}
          </span>
        ) : null}
      </PopoverTrigger>
      <PopoverContent align="end" className="w-72 p-2">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <p className="text-[11px] font-semibold">Watchers</p>
          <Button
            type="button"
            size="xs"
            variant={thread.watching ? "outline" : "default"}
            disabled={pending}
            onClick={toggleFollow}
            className="h-6"
          >
            {thread.watching ? (
              <Users className="size-3" aria-hidden="true" />
            ) : (
              <UserPlus className="size-3" aria-hidden="true" />
            )}
            {thread.watching ? "Following" : "Follow"}
          </Button>
        </div>

        {thread.watchers.length === 0 ? (
          <p className="px-0.5 py-1.5 text-[11px] text-muted-foreground">No watchers yet.</p>
        ) : (
          <ul className="mt-1 max-h-44 space-y-0.5 overflow-y-auto">
            {thread.watchers.map((watcher) => (
              <li key={watcher.userId} className="flex items-center gap-2 rounded-md px-1 py-1">
                <UserAvatar
                  member={{ id: watcher.userId, name: watcher.name, avatarUrl: watcher.avatarUrl }}
                  size="sm"
                />
                <span className="min-w-0 flex-1 truncate text-[11px]">
                  {watcher.name}
                  {watcher.userId === currentUserId ? (
                    <span className="ml-1 text-[10px] text-muted-foreground">(you)</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        )}

        {others.length > 0 ? (
          <>
            <p className="mt-2 border-t border-border/60 px-0.5 pt-2 text-[10px] font-medium text-muted-foreground">
              Workspace members
            </p>
            <ul className="mt-0.5 max-h-36 space-y-0.5 overflow-y-auto">
              {others.slice(0, 8).map((member) => (
                <li
                  key={member.id}
                  className="flex items-center gap-2 rounded-md px-1 py-1 text-[11px] text-muted-foreground"
                >
                  <UserAvatar member={member} size="sm" />
                  <span className="min-w-0 flex-1 truncate">{member.name}</span>
                </li>
              ))}
            </ul>
          </>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
