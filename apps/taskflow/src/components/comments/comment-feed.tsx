import { MessageSquare } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  groupFeedByDate,
  groupThreads,
  latestCommentId,
  sortFeed,
  unreadCommentIds,
  type CollabFeedItem,
  type CommentFilters,
} from "@/lib/collab-utils";
import { useAppStore } from "@/stores/app-store";
import type { CommentThread, TaskComment } from "@/types/collab";
import type { Member } from "@/types/task";
import { ActivityItem } from "./activity-item";
import { CommentItem, type CommentItemActions } from "./comment-item";
import { DateSeparator } from "./date-separator";
import { NewMessagesPill } from "./new-messages-pill";
import { ThreadSummary } from "./thread-summary";

interface CommentFeedProps {
  taskId: string;
  thread: CommentThread;
  currentUser: Member;
  boardId: string;
  assignableMembers: Member[];
  search: string;
  actions: CommentItemActions;
  /** Receives the last comment the reader actually saw, when one exists. */
  onMarkRead: (lastCommentId?: string) => void;
}

const NEAR_BOTTOM_PX = 48;

function isNearBottom(element: HTMLElement): boolean {
  return element.scrollHeight - element.scrollTop - element.clientHeight < NEAR_BOTTOM_PX;
}

function matchesComment(
  comment: TaskComment,
  filters: CommentFilters,
  currentUserId: string,
  search: string,
): boolean {
  if (!filters.comments) return false;
  const needle = search.trim().toLowerCase();
  if (needle) {
    const haystack = [comment.authorName, comment.title ?? "", comment.plainText]
      .join(" ")
      .toLowerCase();
    if (!haystack.includes(needle)) return false;
  }
  if (filters.mentions && !comment.mentions.some((member) => member.id === currentUserId)) {
    return false;
  }
  if (filters.assigned && comment.assignee?.id !== currentUserId) return false;
  if (filters.attachments && comment.attachments.length === 0) return false;
  if (filters.unresolved && (comment.resolved || comment.deletedAt)) return false;
  return true;
}

export function CommentFeed({
  taskId,
  thread,
  currentUser,
  boardId,
  assignableMembers,
  search,
  actions,
  onMarkRead,
}: CommentFeedProps) {
  const filters = useAppStore((state) => state.comments.filters);
  const collapsedDateKeys = useAppStore((state) => state.comments.collapsedDateKeys);
  const toggleDate = useAppStore((state) => state.toggleCollapsedDate);
  const newMessagesCount = useAppStore((state) => state.comments.newMessagesCount);
  const setNewMessagesCount = useAppStore((state) => state.setNewMessagesCount);

  const [manuallyUnread, setManuallyUnread] = useState<Set<string>>(new Set());
  const scrollRef = useRef<HTMLDivElement>(null);
  const atBottomRef = useRef(true);
  const previousCountRef = useRef<number | null>(null);
  const previousIdsRef = useRef<Set<string>>(new Set());
  const markTimerRef = useRef<number | null>(null);
  const onMarkReadRef = useRef(onMarkRead);

  useEffect(() => {
    onMarkReadRef.current = onMarkRead;
  }, [onMarkRead]);

  const roots = useMemo(() => groupThreads(thread.comments), [thread.comments]);
  const allComments = useMemo(() => {
    const list: TaskComment[] = [];
    for (const root of roots) {
      list.push(root, ...root.replies);
    }
    return list;
  }, [roots]);

  // What the server still considers unread. Manually marked rows are only a
  // local styling concern and must never trigger or block a read write.
  const serverUnreadIds = useMemo(
    () => unreadCommentIds(thread.comments, thread, currentUser.id),
    [thread, currentUser.id],
  );

  const unreadIds = useMemo(() => {
    if (manuallyUnread.size === 0) return serverUnreadIds;
    const ids = new Set(serverUnreadIds);
    for (const id of manuallyUnread) ids.add(id);
    return ids;
  }, [manuallyUnread, serverUnreadIds]);

  // Latest comment that can anchor the read cursor; kept in a ref so the
  // debounced mark-read always sends the newest ID without changing identity.
  const latestId = useMemo(() => latestCommentId(allComments), [allComments]);
  const latestIdRef = useRef(latestId);
  const serverUnreadIdsRef = useRef(serverUnreadIds);

  useEffect(() => {
    latestIdRef.current = latestId;
  }, [latestId]);

  useEffect(() => {
    serverUnreadIdsRef.current = serverUnreadIds;
  }, [serverUnreadIds]);

  const advanceFilters =
    filters.mentions || filters.assigned || filters.attachments || filters.unresolved;

  const items = useMemo(() => {
    const commentItems = roots
      .filter(
        (root) =>
          matchesComment(root, filters, currentUser.id, search) ||
          root.replies.some((reply) => matchesComment(reply, filters, currentUser.id, search)),
      )
      .map((root) => ({ root }));
    const activityItems =
      filters.activity && !advanceFilters
        ? thread.activity.filter((activity) => {
            if (!search.trim()) return true;
            return (
              activity.actorName.toLowerCase().includes(search.trim().toLowerCase()) ||
              activity.text.toLowerCase().includes(search.trim().toLowerCase())
            );
          })
        : [];

    const feed = sortFeed(
      commentItems.map((item) => item.root),
      activityItems,
    );
    return { groups: groupFeedByDate(feed), feed };
  }, [advanceFilters, currentUser.id, filters, roots, search, thread.activity]);

  const clearMarkTimer = useCallback(() => {
    if (markTimerRef.current !== null) {
      window.clearTimeout(markTimerRef.current);
      markTimerRef.current = null;
    }
  }, []);

  /**
   * A read may only be recorded when the reader is at the bottom right now and
   * every server-unread comment is rendered (nothing hidden by a filter, a
   * collapsed day, or a collapsed reply thread). Checked at fire time so a
   * scroll away or a late refetch cancels the write.
   */
  const canMarkReadNow = useCallback((): boolean => {
    const element = scrollRef.current;
    if (!element || !isNearBottom(element)) return false;
    const unread = serverUnreadIdsRef.current;
    if (unread.size === 0) return false;
    for (const id of unread) {
      if (!element.querySelector(`[data-comment-id="${id}"]`)) return false;
    }
    return true;
  }, []);

  const scheduleMarkRead = useCallback(() => {
    // Nothing new on the server: don't write on every scroll or manual unread.
    if (serverUnreadIdsRef.current.size === 0) return;
    clearMarkTimer();
    // Capture the anchor at schedule time; later comments reschedule this.
    const anchor = latestIdRef.current;
    markTimerRef.current = window.setTimeout(() => {
      markTimerRef.current = null;
      if (!canMarkReadNow()) return;
      onMarkReadRef.current(anchor);
    }, 1000);
  }, [canMarkReadNow, clearMarkTimer]);

  const scrollToBottom = useCallback(() => {
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
    atBottomRef.current = true;
    setNewMessagesCount(0);
  }, [setNewMessagesCount]);

  useLayoutEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const unread =
      serverUnreadIds.size > 0 ? element.querySelector<HTMLElement>('[data-unread="true"]') : null;
    if (unread) {
      unread.scrollIntoView({ block: "center" });
      // A short feed can land on the bottom while showing the first unread
      // item; that means the latest comment was reached too.
      const atBottom = isNearBottom(element);
      atBottomRef.current = atBottom;
      if (atBottom) {
        setNewMessagesCount(0);
        scheduleMarkRead();
      }
    } else if (serverUnreadIds.size > 0) {
      // Unread rows are hidden by the current filter/search or a collapsed
      // thread, so the reader has not seen them; keep the dot.
      atBottomRef.current = isNearBottom(element);
    } else {
      element.scrollTop = element.scrollHeight;
      atBottomRef.current = true;
    }
    // Only run when the open task changes; later updates must not reset scroll.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taskId]);

  useEffect(() => {
    // Replies count as new messages too, so track the flattened thread.
    const total = allComments.length;
    if (previousCountRef.current === null) {
      previousCountRef.current = total;
      previousIdsRef.current = new Set(allComments.map((comment) => comment.id));
      return;
    }
    if (total > previousCountRef.current) {
      const newComments = allComments.filter((comment) => !previousIdsRef.current.has(comment.id));
      const fromOther = newComments.some((comment) => comment.authorId !== currentUser.id);
      if (!atBottomRef.current && fromOther) {
        setNewMessagesCount(useAppStore.getState().comments.newMessagesCount + newComments.length);
      } else if (atBottomRef.current) {
        scrollToBottom();
        scheduleMarkRead();
      }
    }
    previousCountRef.current = total;
    previousIdsRef.current = new Set(allComments.map((comment) => comment.id));
  }, [allComments, currentUser.id, scheduleMarkRead, scrollToBottom, setNewMessagesCount]);

  useEffect(() => {
    return () => clearMarkTimer();
  }, [clearMarkTimer]);

  function handleScroll() {
    const element = scrollRef.current;
    if (!element) return;
    const atBottom = isNearBottom(element);
    atBottomRef.current = atBottom;
    if (!atBottom) return;
    if (serverUnreadIdsRef.current.size === 0) return;
    setNewMessagesCount(0);
    scheduleMarkRead();
  }

  function jumpToFirstUnread() {
    const element = scrollRef.current;
    if (!element) return;
    const unread = element.querySelector<HTMLElement>('[data-unread="true"]');
    if (unread) {
      unread.scrollIntoView({ behavior: "smooth", block: "center" });
      atBottomRef.current = false;
    } else {
      scrollToBottom();
    }
    setNewMessagesCount(0);
  }

  const feedActions: CommentItemActions = {
    ...actions,
    onMarkUnread: (comment) => {
      setManuallyUnread((current) => new Set(current).add(comment.id));
    },
  };

  const hasActiveView =
    search.trim().length > 0 || advanceFilters || !filters.comments || !filters.activity;

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain scroll-smooth"
      >
        <div
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          aria-label="Task comments and activity"
          className="px-4 pt-1 pb-4"
        >
          {items.groups.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-2 py-14 text-center">
              <span className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground">
                <MessageSquare className="size-4" aria-hidden="true" />
              </span>
              <p className="text-[12px] font-medium">
                {hasActiveView ? "No comments match this view." : "No comments yet."}
              </p>
              <p className="max-w-56 text-[11px] text-muted-foreground">
                {hasActiveView
                  ? "Try clearing search or filters to see the full discussion."
                  : "Start the conversation with your team."}
              </p>
            </div>
          ) : (
            items.groups.map((group) => {
              const collapsed = collapsedDateKeys.includes(group.key);
              return (
                <section key={group.key} aria-label={group.label}>
                  <DateSeparator
                    label={group.label}
                    dateKey={group.key}
                    collapsed={collapsed}
                    hiddenCount={group.items.length}
                    onToggle={toggleDate}
                  />
                  {!collapsed ? (
                    <div className="space-y-0.5">
                      {group.items.map((item) => (
                        <FeedEntry
                          key={item.kind + "-" + item.id}
                          item={item}
                          boardId={boardId}
                          assignableMembers={assignableMembers}
                          unreadIds={unreadIds}
                          search={search}
                          actions={feedActions}
                        />
                      ))}
                    </div>
                  ) : null}
                </section>
              );
            })
          )}

          <div data-feed-bottom aria-hidden="true" />
        </div>
      </div>

      <NewMessagesPill
        count={newMessagesCount}
        onJump={jumpToFirstUnread}
        onDismiss={() => setNewMessagesCount(0)}
      />
    </div>
  );
}

function FeedEntry({
  item,
  boardId,
  assignableMembers,
  unreadIds,
  search,
  actions,
}: {
  item: CollabFeedItem;
  boardId: string;
  assignableMembers: Member[];
  unreadIds: Set<string>;
  search: string;
  actions: CommentItemActions;
}) {
  if (item.kind === "activity") {
    return <ActivityItem activity={item.activity} />;
  }

  const comment = item.comment;
  return (
    <div>
      <CommentItem
        comment={comment}
        boardId={boardId}
        assignableMembers={assignableMembers}
        isUnread={unreadIds.has(comment.id)}
        search={search}
        actions={actions}
      />
      {comment.replies.length > 0 ? (
        <ThreadSummary
          replies={comment.replies}
          boardId={boardId}
          assignableMembers={assignableMembers}
          unreadIds={unreadIds}
          search={search}
          actions={actions}
        />
      ) : null}
    </div>
  );
}
