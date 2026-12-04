import { clsx } from "clsx";
import { AlertTriangle, CheckCheck, Inbox, Loader2, X } from "lucide-react";
import { formatRelativeTime } from "../lib/format";
import type { AppNotification, ConnectionStatus } from "../lib/types";
import { ConnectionNote } from "./ConnectionStatus";

interface NotificationsPanelProps {
  notifications: AppNotification[];
  loading: boolean;
  error: string | null;
  unreadCount: number;
  markingRead: boolean;
  connection: ConnectionStatus;
  onMarkAllRead: () => void;
  onRetry: () => void;
  onClose: () => void;
}

export function NotificationsPanel({
  notifications,
  loading,
  error,
  unreadCount,
  markingRead,
  connection,
  onMarkAllRead,
  onRetry,
  onClose,
}: NotificationsPanelProps) {
  return (
    <div
      className="popover notif-panel"
      id="notifications-panel"
      role="dialog"
      aria-label="Notifications"
    >
      <div className="notif-panel__head">
        <div>
          <p className="eyebrow">Inbox</p>
          <h2>Notifications</h2>
        </div>
        <div className="notif-panel__head-actions">
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onMarkAllRead}
            disabled={markingRead || unreadCount === 0}
          >
            {markingRead ? (
              <Loader2 className="spin" size={14} aria-hidden="true" />
            ) : (
              <CheckCheck size={14} aria-hidden="true" />
            )}
            Mark all read
          </button>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            onClick={onClose}
            aria-label="Close notifications"
          >
            <X size={16} aria-hidden="true" />
          </button>
        </div>
      </div>

      {error ? (
        <div className="notif-panel__error" role="alert">
          <AlertTriangle size={15} aria-hidden="true" />
          <p>{error}</p>
          <button type="button" className="btn btn--sm" onClick={onRetry}>
            Retry
          </button>
        </div>
      ) : null}

      <div className="notif-panel__list">
        {loading && notifications.length === 0 ? (
          <div className="notif-skeletons" aria-hidden="true">
            <span className="notif-skeleton" />
            <span className="notif-skeleton" />
            <span className="notif-skeleton" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="notif-empty">
            <Inbox size={22} aria-hidden="true" />
            <p>No notifications yet.</p>
            <span>Task events and email reminders will land here as they happen.</span>
          </div>
        ) : (
          <ul className="notif-list">
            {notifications.map((notification) => {
              const title = notification.title?.trim() || "Task update";
              const body = notification.body?.trim() || notification.message?.trim() || null;
              const isUnread = !notification.read_at;

              return (
                <li key={notification.id} className={clsx("notif-item", isUnread && "is-unread")}>
                  <span className="notif-item__dot" aria-hidden="true" />
                  <div className="notif-item__body">
                    <p className="notif-item__title">
                      {isUnread ? <span className="sr-only">Unread: </span> : null}
                      {title}
                    </p>
                    {body ? <p className="notif-item__text">{body}</p> : null}
                    <time className="notif-item__time" dateTime={notification.created_at}>
                      {formatRelativeTime(notification.created_at)}
                    </time>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="notif-panel__foot">
        <ConnectionNote status={connection} />
        <span className="notif-panel__count">
          {unreadCount === 0 ? "Nothing unread" : `${unreadCount} unread`}
        </span>
      </div>
    </div>
  );
}
