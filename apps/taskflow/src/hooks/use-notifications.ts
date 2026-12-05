import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
} from "@tanstack/react-query";
import { useSession } from "@/lib/auth-store";
import {
  fetchNotificationsPage,
  fetchUnreadNotificationCount,
  markAllNotificationsRead,
  markNotificationRead,
} from "@/lib/notifications";
import type { NotificationFilter, NotificationPage } from "@/types/notification";

export const notificationKeys = {
  root: ["notifications"] as const,
  feeds: (userId: string) => ["notifications", userId] as const,
  feed: (userId: string, filter: NotificationFilter) => ["notifications", userId, filter] as const,
  unread: (userId: string) => ["notifications", "unread", userId] as const,
};

function useNotificationUserId(): string {
  const session = useSession();
  if (!session) throw new Error("Your session has expired. Sign in again.");
  return session.user.id;
}

function useNotificationInvalidator() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: notificationKeys.root });
  };
}

type FeedCache = InfiniteData<NotificationPage>;

interface ReadMutationContext {
  previousFeeds: Array<[readonly unknown[], FeedCache | undefined]>;
  previousUnread: number | undefined;
}

function useReadCacheRollback() {
  const client = useQueryClient();
  const userId = useNotificationUserId();

  async function snapshot(): Promise<ReadMutationContext> {
    await client.cancelQueries({ queryKey: notificationKeys.root });
    return {
      previousFeeds: client.getQueriesData<FeedCache>({ queryKey: notificationKeys.feeds(userId) }),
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
    client.setQueriesData<FeedCache>({ queryKey: notificationKeys.feeds(userId) }, (current) => {
      if (!current) return current;
      return {
        ...current,
        pages: current.pages.map((page) => updater(page) ?? page),
      };
    });
  }

  return { client, userId, snapshot, rollback, updateFeeds };
}

/** Paged, newest-first notifications for the active filter. */
export function useNotifications(filter: NotificationFilter) {
  const userId = useNotificationUserId();

  return useInfiniteQuery({
    queryKey: notificationKeys.feed(userId, filter),
    queryFn: ({ pageParam }) => fetchNotificationsPage(userId, filter, pageParam),
    initialPageParam: 0,
    getNextPageParam: (lastPage) => (lastPage.hasMore ? lastPage.page + 1 : undefined),
    staleTime: 15_000,
    throwOnError: false,
  });
}

/**
 * Exact unread count shared by the inbox header, sidebar, and mobile nav.
 * React Query dedupes every caller onto this single query key.
 */
export function useNotificationUnreadCount(): number {
  const userId = useNotificationUserId();
  const { data } = useQuery({
    queryKey: notificationKeys.unread(userId),
    queryFn: () => fetchUnreadNotificationCount(userId),
    staleTime: 30_000,
    throwOnError: false,
  });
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
        client.setQueryData<number>(notificationKeys.unread(userId), (count) =>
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
      client.setQueryData<number>(notificationKeys.unread(userId), 0);
      return context;
    },
    onError: (_error, _variables, context) => rollback(context),
    onSettled: invalidate,
  });
}
