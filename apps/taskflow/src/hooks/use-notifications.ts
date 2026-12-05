import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { markAllNotificationsRead, markNotificationRead } from "@/lib/notifications";
import {
  notificationKeys,
  notificationsFeedQueryOptions,
  queryKeys,
  unreadNotificationCountQueryOptions,
} from "@/lib/query-keys";
import { invalidateNotifications } from "@/lib/query-invalidation";
import { useSessionUserId } from "@/stores/session-store";
import type { NotificationFilter, NotificationPage } from "@/types/notification";

export { notificationKeys };

function useNotificationInvalidator() {
  const client = useQueryClient();
  return () => invalidateNotifications(client);
}

type FeedCache = InfiniteData<NotificationPage>;

/**
 * Feeds and the unread count share the ["notifications", userId] prefix, so
 * prefix-wide updates must skip the count cache.
 */
function isFeedCache(value: unknown): value is FeedCache {
  return typeof value === "object" && value !== null && Array.isArray((value as FeedCache).pages);
}

interface ReadMutationContext {
  previousFeeds: Array<[readonly unknown[], FeedCache]>;
  previousUnread: number | undefined;
}

function useReadCacheRollback() {
  const client = useQueryClient();
  const userId = useSessionUserId();

  async function snapshot(): Promise<ReadMutationContext> {
    await client.cancelQueries({ queryKey: notificationKeys.root });
    return {
      previousFeeds: client
        .getQueriesData<FeedCache | number>({ queryKey: notificationKeys.feeds(userId) })
        .filter((entry): entry is [readonly unknown[], FeedCache] => isFeedCache(entry[1])),
      previousUnread: client.getQueryData<number>(notificationKeys.unread(userId)),
    };
  }

  function rollback(context: ReadMutationContext | undefined) {
    if (!context) return;
    for (const [key, data] of context.previousFeeds) {
      client.setQueryData(key, data);
    }
    client.setQueryData(notificationKeys.unread(userId), context.previousUnread);
  }

  function updateFeeds(updater: (page: NotificationPage) => NotificationPage | null) {
    client.setQueriesData<FeedCache | number>(
      { queryKey: notificationKeys.feeds(userId) },
      (current) => {
        if (!isFeedCache(current)) return current;
        return {
          ...current,
          pages: current.pages.map((page) => updater(page) ?? page),
        };
      },
    );
  }

  return { client, userId, snapshot, rollback, updateFeeds };
}

/** Paged, newest-first notifications for the active filter. */
export function useNotifications(filter: NotificationFilter) {
  const userId = useSessionUserId();
  return useInfiniteQuery(notificationsFeedQueryOptions(userId, filter));
}

/**
 * Exact unread count shared by the inbox header, sidebar, and mobile nav.
 * React Query dedupes every caller onto this single query key.
 */
export function useNotificationUnreadCount(): number {
  const userId = useSessionUserId();
  const { data } = useQuery(unreadNotificationCountQueryOptions(userId));
  return data ?? 0;
}

export function useMarkNotificationRead() {
  const invalidate = useNotificationInvalidator();
  const { client, userId, snapshot, rollback, updateFeeds } = useReadCacheRollback();

  return useMutation({
    mutationFn: (notificationId: string) => markNotificationRead(notificationId),
    onMutate: async (notificationId): Promise<ReadMutationContext> => {
      const context = await snapshot();
      const readAt = new Date().toISOString();
      let wasUnread = false;
      updateFeeds((page) => ({
        ...page,
        items: page.items.map((item) => {
          if (item.id !== notificationId || item.readAt) return item;
          wasUnread = true;
          return { ...item, readAt };
        }),
      }));
      if (wasUnread) {
        client.setQueryData<number>(queryKeys.unreadNotificationCount(userId), (count) =>
          Math.max(0, (count ?? 0) - 1),
        );
      }
      return context;
    },
    onError: (_error, _notificationId, context) => rollback(context),
    onSettled: invalidate,
  });
}

export function useMarkAllNotificationsRead() {
  const invalidate = useNotificationInvalidator();
  const { client, userId, snapshot, rollback, updateFeeds } = useReadCacheRollback();

  return useMutation({
    mutationFn: () => markAllNotificationsRead(userId),
    onMutate: async (): Promise<ReadMutationContext> => {
      const context = await snapshot();
      const readAt = new Date().toISOString();
      updateFeeds((page) => ({
        ...page,
        items: page.items.map((item) => (item.readAt ? item : { ...item, readAt })),
      }));
      client.setQueryData<number>(queryKeys.unreadNotificationCount(userId), 0);
      return context;
    },
    onError: (_error, _variables, context) => rollback(context),
    onSettled: invalidate,
  });
}
