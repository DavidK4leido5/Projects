import { useMemo, useState, type UIEvent } from "react";
import { formatDistanceToNow } from "date-fns";
import {
  AtSign,
  CheckCheck,
  Inbox as InboxIcon,
  Loader2,
  MessageSquare,
  PencilLine,
  TriangleAlert,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { EmptyState } from "@/components/shared/empty-state";
import { MemberAvatar } from "@/components/members/member-avatar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  useMarkAllNotificationsRead,
  useMarkNotificationRead,
  useNotificationUnreadCount,
  useNotifications,
} from "@/hooks/use-notifications";
import {
  NOTIFICATION_FILTERS,
  notificationHref,
  type NotificationAvailability,
} from "@/lib/notifications";
import { cn } from "@/lib/utils";
import type { NotificationFilter, NotificationItem } from "@/types/notification";

const EMPTY_STATES: Record<
  NotificationFilter,
  { icon: LucideIcon; title: string; description: string }
> = {
  all: {
    icon: InboxIcon,
    title: "You're all caught up",
    description: "New mentions, comments, task updates, and board invites will land here.",
  },
  unread: {
    icon: CheckCheck,
    title: "No unread notifications",
    description: "You have read everything in your inbox.",
  },
  assigned: {
    icon: UserRoundCheck,
    title: "No assignments yet",
    description: "Tasks assigned to you and boards you're invited to will show up here.",
  },
  mentions: {
    icon: AtSign,
    title: "No mentions yet",
    description: "When a teammate @mentions you, it will show up here.",
  },
  comments: {
    icon: MessageSquare,
    title: "No comments yet",
    description: "Comments and replies on your tasks will show up here.",
  },
  updates: {
    icon: PencilLine,
    title: "No updates yet",
    description: "Task, checklist, and attachment changes will show up here.",
  },
};

function relativeTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return formatDistanceToNow(date, { addSuffix: true });
}

function NotificationRow({
  item,
  available,
  onOpen,
}: {
  item: NotificationItem;
  available: NotificationAvailability;
  onOpen: (item: NotificationItem) => void;
}) {
  const unread = !item.readAt;
  const href = notificationHref(item, available);
  const className = cn(
    "flex w-full items-start gap-3 rounded-xl border border-border/70 bg-background px-3 py-3 text-left outline-none transition-colors",
    "hover:bg-muted/40 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40",
  );

  const content = (
    <>
      <span className="relative shrink-0">
        <MemberAvatar
          id={item.actorId ?? item.id}
          name={item.actorName}
          avatarUrl={item.actorAvatarUrl}
          className="size-8"
        />
        {unread ? (
          <span
            className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-sky-500 ring-2 ring-card"
            aria-hidden="true"
          />
        ) : null}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-3">
          <span
            className={cn(
              "min-w-0 flex-1 truncate text-[13px] text-foreground",
              unread ? "font-medium" : "font-normal",
            )}
          >
            {item.title}
          </span>
          <time dateTime={item.createdAt} className="shrink-0 text-[10.5px] text-muted-foreground">
            {relativeTime(item.createdAt)}
          </time>
        </span>
        {item.lines.length > 0 ? (
          <span className="mt-0.5 flex flex-col gap-0.5">
            {item.lines.map((line, index) => (
              <span
                key={`${item.id}-line-${index}`}
                className="block truncate text-[11.5px] leading-relaxed text-muted-foreground"
              >
                {line}
              </span>
            ))}
          </span>
        ) : null}
        {unread ? <span className="sr-only">Unread</span> : null}
      </span>
    </>
  );

  if (href) {
    return (
      <li>
        <Link href={href} onClick={() => onOpen(item)} className={className}>
          {content}
        </Link>
      </li>
    );
  }

  return (
    <li>
      <button type="button" onClick={() => onOpen(item)} className={className}>
        {content}
      </button>
    </li>
  );
}

function NotificationSkeleton() {
  return (
    <div className="flex flex-col gap-1.5" role="status" aria-label="Loading notifications">
      {Array.from({ length: 6 }).map((_, index) => (
        <div
          key={index}
          className="flex items-start gap-3 rounded-xl border border-border/70 bg-background px-3 py-3"
        >
          <Skeleton className="size-8 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3 w-2/3" />
            <Skeleton className="h-2.5 w-full" />
            <Skeleton className="h-2.5 w-4/5" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function InboxPage() {
  const [filter, setFilter] = useState<NotificationFilter>("all");
  const unreadCount = useNotificationUnreadCount();
  const notifications = useNotifications(filter);
  const markRead = useMarkNotificationRead();
  const markAllRead = useMarkAllNotificationsRead();

  const workspace = useWorkspace();
  const items = notifications.data?.pages.flatMap((page) => page.items) ?? [];
  const empty = EMPTY_STATES[filter];
  // Notifications outlive tasks and board memberships. Resolve links against
  // the current workspace so a deleted task falls back to its board and a
  // revoked board stays as a read-only inbox row instead of a dead end.
  const available = useMemo<NotificationAvailability>(
    () => ({
      taskIds: new Set(workspace.tasks.map((task) => task.id)),
      boardIds: new Set(workspace.boards.map((board) => board.id)),
    }),
    [workspace.boards, workspace.tasks],
  );

  const sentinelRef = useInfiniteScroll<HTMLDivElement>(
    Boolean(notifications.hasNextPage) && !notifications.isFetchingNextPage,
    () => {
      void notifications.fetchNextPage();
    },
  );

  // Navigable rows use <Link> for history semantics; this only marks them read.
  function openNotification(item: NotificationItem) {
    if (!item.readAt) markRead.mutate(item.id);
  }

  // Fallback for browsers where the sentinel observer misses a fast scroll.
  function handleScroll(event: UIEvent<HTMLDivElement>) {
    const node = event.currentTarget;
    if (!notifications.hasNextPage || notifications.isFetchingNextPage) return;
    if (node.scrollHeight <= node.clientHeight) return;
    if (node.scrollHeight - node.scrollTop - node.clientHeight > 240) return;
    void notifications.fetchNextPage();
  }

  return (
    <section className="flex w-full flex-1 flex-col gap-4 lg:min-h-0">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading text-[18px] font-semibold leading-tight text-foreground">
            Inbox
          </h1>
          <p className="mt-1 text-[12px] text-muted-foreground">
            Mentions, comments, task updates, and board invites land here.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {unreadCount > 0 ? (
            <span className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10.5px] font-medium tabular-nums text-muted-foreground">
              {unreadCount} unread
            </span>
          ) : null}
          <Button
            variant="outline"
            size="sm"
            onClick={() => markAllRead.mutate()}
            disabled={unreadCount === 0 || markAllRead.isPending}
            className="gap-1.5 text-[12px]"
          >
            {markAllRead.isPending ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <CheckCheck className="size-3.5" aria-hidden="true" />
            )}
            Mark all read
          </Button>
        </div>
      </header>

      <div
        role="group"
        aria-label="Filter notifications"
        className="-mx-3 flex snap-x gap-1.5 overflow-x-auto scroll-px-3 px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 [&::-webkit-scrollbar]:hidden"
      >
        {NOTIFICATION_FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={cn(
                "inline-flex h-8 shrink-0 snap-start scroll-ml-3 items-center rounded-full px-3 text-xs font-medium whitespace-nowrap transition-colors first:scroll-ml-0",
                active
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div
        key={filter}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain lg:pr-1"
      >
        {notifications.isPending ? (
          <NotificationSkeleton />
        ) : notifications.isError ? (
          <EmptyState
            icon={TriangleAlert}
            title="Couldn't load notifications"
            description={
              notifications.error instanceof Error && notifications.error.message
                ? notifications.error.message
                : "Something went wrong while loading your inbox. Try again in a moment."
            }
            actionLabel="Try again"
            onAction={() => void notifications.refetch()}
          />
        ) : items.length === 0 ? (
          <EmptyState icon={empty.icon} title={empty.title} description={empty.description} />
        ) : (
          <>
            <ul className="flex flex-col gap-1.5">
              {items.map((item) => (
                <NotificationRow
                  key={item.id}
                  item={item}
                  available={available}
                  onOpen={openNotification}
                />
              ))}
            </ul>
            <div ref={sentinelRef} aria-hidden="true" className="h-px w-full" />
            {notifications.isFetchingNextPage ? (
              <p className="flex items-center justify-center gap-2 py-4 text-[11px] text-muted-foreground">
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Loading more...
              </p>
            ) : notifications.hasNextPage ? null : (
              <p className="py-4 text-center text-[11px] text-muted-foreground">
                You're all caught up.
              </p>
            )}
          </>
        )}
      </div>
    </section>
  );
}
