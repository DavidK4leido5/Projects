import { supabase } from "@/lib/supabase";
import type {
  NotificationFilter,
  NotificationItem,
  NotificationPage,
  NotificationPayload,
  NotificationRow,
} from "@/types/notification";

export const NOTIFICATION_PAGE_SIZE = 20;

export const NOTIFICATION_FILTERS: ReadonlyArray<{ value: NotificationFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "assigned", label: "Assigned" },
  { value: "mentions", label: "Mentions" },
  { value: "comments", label: "Comments" },
  { value: "updates", label: "Updates" },
];

function notificationsTable() {
  return supabase.schema("taskflow").from("notifications");
}

function errorMessage(error: { message?: string } | null, fallback: string): string {
  return error?.message?.trim() || fallback;
}

/** Worker-supplied links are only trusted when they stay inside the app. */
function internalPath(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const path = value.trim();
  // Also reject backslash-prefixed paths: browsers treat /\\host as //host.
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/\\")) return undefined;
  return path;
}

/** Resources the signed-in user can currently open. */
export interface NotificationAvailability {
  taskIds: ReadonlySet<string>;
  boardIds: ReadonlySet<string>;
}

/**
 * Click target for a notification row. The stored row wins over the worker's
 * old payload href: a deleted task nulls task_id but leaves the URL in payload,
 * which would otherwise deep-link into a dead task page.
 *
 * Boardless rows only follow the worker's href when they are daily digests;
 * other boardless rows (such as an invitation whose board was deleted) stay
 * non-navigable when availability is supplied. With availability supplied,
 * board links are only returned when the current workspace still contains the
 * board (and task, if the row has one). A notification for a deleted task
 * falls back to its board; one for a board the user was removed from stays in
 * the inbox as a non-navigable row.
 */
export function notificationHref(
  item: Pick<NotificationItem, "href" | "boardId" | "taskId" | "kind">,
  available?: NotificationAvailability,
): string | null {
  if (!item.boardId) {
    if (available) return item.kind === "daily.digest" ? (item.href ?? null) : null;
    return item.href ?? null;
  }
  if (available && !available.boardIds.has(item.boardId)) return null;
  if (available && item.taskId && !available.taskIds.has(item.taskId)) {
    return `/boards/${item.boardId}`;
  }
  return item.taskId ? `/boards/${item.boardId}/tasks/${item.taskId}` : `/boards/${item.boardId}`;
}

/** Maps a raw PostgREST row to the shape the inbox renders. */
export function mapNotification(row: NotificationRow): NotificationItem {
  const payload: NotificationPayload = row.payload ?? {};
  const body = typeof row.body === "string" ? row.body.trim() : "";
  const lines = Array.isArray(payload.lines)
    ? payload.lines.filter((line): line is string => typeof line === "string" && line.trim() !== "")
    : [];

  return {
    id: row.id,
    userId: row.user_id,
    taskId: row.task_id ?? undefined,
    boardId: row.board_id ?? undefined,
    href: internalPath(payload.href),
    actorId: row.actor_id ?? undefined,
    actorName: payload.actorName?.trim() || "Taskflow",
    actorAvatarUrl: payload.actorAvatarUrl || undefined,
    kind: row.kind,
    kinds: row.kinds ?? [],
    title: row.title || "Notification",
    body,
    lines: lines.length > 0 ? lines : body ? [body] : [],
    eventCount:
      typeof payload.eventCount === "number" && payload.eventCount > 0 ? payload.eventCount : 1,
    readAt: row.read_at ?? undefined,
    createdAt: row.created_at,
  };
}

/** Newest-first page of the signed-in user's notifications, filtered server-side. */
export async function fetchNotificationsPage(
  userId: string,
  filter: NotificationFilter,
  page: number,
): Promise<NotificationPage> {
  const from = page * NOTIFICATION_PAGE_SIZE;

  let query = notificationsTable().select("*").eq("user_id", userId);

  if (filter === "unread") query = query.is("read_at", null);
  // Board invitations carry kinds {board, assigned} with a null task id, so the
  // same contains filter includes them alongside task assignments.
  else if (filter === "assigned") query = query.contains("kinds", ["assigned"]);
  else if (filter === "mentions") query = query.contains("kinds", ["mention"]);
  else if (filter === "comments") query = query.contains("kinds", ["comment"]);
  else if (filter === "updates")
    query = query.overlaps("kinds", ["update", "checklist", "attachment"]);

  const { data, error } = await query
    .order("created_at", { ascending: false })
    .order("id", { ascending: false })
    .range(from, from + NOTIFICATION_PAGE_SIZE - 1);

  if (error) throw new Error(errorMessage(error, "Could not load your notifications."));

  const rows = (data ?? []) as unknown as NotificationRow[];
  return {
    items: rows.map(mapNotification),
    page,
    hasMore: rows.length === NOTIFICATION_PAGE_SIZE,
  };
}

/** Exact count of unread notifications for the sidebar and mobile badges. */
export async function fetchUnreadNotificationCount(userId: string): Promise<number> {
  const { count, error } = await notificationsTable()
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .is("read_at", null);

  if (error) throw new Error(errorMessage(error, "Could not load the unread count."));
  return count ?? 0;
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  const { error } = await notificationsTable()
    .update({ read_at: new Date().toISOString() })
    .eq("id", notificationId);

  if (error) throw new Error(errorMessage(error, "Could not mark the notification as read."));
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await notificationsTable()
    .update({ read_at: new Date().toISOString() })
    .eq("user_id", userId)
    .is("read_at", null);

  if (error) throw new Error(errorMessage(error, "Could not mark your notifications as read."));
}
