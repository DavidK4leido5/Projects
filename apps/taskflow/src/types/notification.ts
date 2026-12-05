export type NotificationFilter =
  "all" | "unread" | "assigned" | "mentions" | "comments" | "updates";

/** Structured summary written by the notification worker alongside each row. */
export interface NotificationPayload {
  taskTitle?: string;
  boardName?: string;
  actorName?: string;
  actorAvatarUrl?: string;
  lines?: string[];
  eventCount?: number;
  /** In-app destination supplied by the worker; board invitations use the board route. */
  href?: string;
}

/** Raw `taskflow.notifications` row as exposed by PostgREST. */
export interface NotificationRow {
  id: string;
  user_id: string;
  task_id: string | null;
  event_id: string | null;
  batch_id: string | null;
  board_id: string | null;
  actor_id: string | null;
  kind: string;
  kinds: string[] | null;
  title: string;
  body: string;
  payload: NotificationPayload | null;
  read_at: string | null;
  created_at: string;
}

/** Row shape the inbox renders, with payload defaults resolved. */
export interface NotificationItem {
  id: string;
  userId: string;
  taskId?: string;
  boardId?: string;
  /** Resolved in-app destination; board-only notifications link to their board. */
  href?: string;
  actorId?: string;
  actorName: string;
  actorAvatarUrl?: string;
  kind: string;
  kinds: string[];
  title: string;
  body: string;
  lines: string[];
  eventCount: number;
  readAt?: string;
  createdAt: string;
}

export interface NotificationPage {
  items: NotificationItem[];
  page: number;
  hasMore: boolean;
}
