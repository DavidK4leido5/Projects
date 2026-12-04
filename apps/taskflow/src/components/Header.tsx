import { Bell, ChevronDown, LogOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { AppNotification, ConnectionStatus } from "../lib/types";
import { Brand } from "./Brand";
import { ConnectionPill } from "./ConnectionStatus";
import { NotificationsPanel } from "./NotificationsPanel";

interface HeaderProps {
  email: string;
  connection: ConnectionStatus;
  notifications: AppNotification[];
  notificationsLoading: boolean;
  notificationsError: string | null;
  unreadCount: number;
  markingRead: boolean;
  signingOut: boolean;
  onMarkAllRead: () => void;
  onRetryNotifications: () => void;
  onSignOut: () => void;
}

export function Header({
  email,
  connection,
  notifications,
  notificationsLoading,
  notificationsError,
  unreadCount,
  markingRead,
  signingOut,
  onMarkAllRead,
  onRetryNotifications,
  onSignOut,
}: HeaderProps) {
  const [bellOpen, setBellOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);

  const actionsRef = useRef<HTMLDivElement>(null);
  const bellButtonRef = useRef<HTMLButtonElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const initial = email.trim().charAt(0).toUpperCase() || "?";

  useEffect(() => {
    if (!bellOpen && !menuOpen) {
      return;
    }

    function handlePointerDown(event: PointerEvent) {
      if (!actionsRef.current?.contains(event.target as Node)) {
        setBellOpen(false);
        setMenuOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") {
        return;
      }

      if (bellOpen) {
        setBellOpen(false);
        bellButtonRef.current?.focus();
      }

      if (menuOpen) {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    }

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [bellOpen, menuOpen]);

  function toggleBell() {
    setMenuOpen(false);
    setBellOpen((open) => !open);
  }

  function toggleMenu() {
    setBellOpen(false);
    setMenuOpen((open) => !open);
  }

  function handleSignOut() {
    setMenuOpen(false);
    onSignOut();
  }

  return (
    <header className="app-header">
      <div className="shell app-header__inner">
        <Brand size="sm" />

        <div className="header-actions" ref={actionsRef}>
          <ConnectionPill status={connection} />

          <div className="notif">
            <button
              ref={bellButtonRef}
              type="button"
              className="icon-btn"
              onClick={toggleBell}
              aria-label={
                unreadCount > 0 ? `Notifications, ${unreadCount} unread` : "Notifications"
              }
              aria-expanded={bellOpen}
              aria-controls="notifications-panel"
            >
              <Bell size={19} aria-hidden="true" />
              {unreadCount > 0 ? (
                <span className="badge-dot" aria-hidden="true">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </button>

            {bellOpen ? (
              <NotificationsPanel
                notifications={notifications}
                loading={notificationsLoading}
                error={notificationsError}
                unreadCount={unreadCount}
                markingRead={markingRead}
                connection={connection}
                onMarkAllRead={onMarkAllRead}
                onRetry={onRetryNotifications}
                onClose={() => setBellOpen(false)}
              />
            ) : null}
          </div>

          <div className="user-menu">
            <button
              ref={menuButtonRef}
              type="button"
              className="user-btn"
              onClick={toggleMenu}
              aria-expanded={menuOpen}
              aria-controls="account-panel"
              aria-label={`Account menu for ${email}`}
            >
              <span className="user-avatar" aria-hidden="true">
                {initial}
              </span>
              <span className="user-email">{email}</span>
              <ChevronDown size={14} aria-hidden="true" />
            </button>

            {menuOpen ? (
              <div
                className="popover user-popover"
                id="account-panel"
                role="dialog"
                aria-label="Account"
              >
                <p className="eyebrow">Signed in as</p>
                <p className="user-popover__email">{email}</p>
                <button
                  type="button"
                  className="menu-item"
                  onClick={handleSignOut}
                  disabled={signingOut}
                >
                  <LogOut size={15} aria-hidden="true" />
                  {signingOut ? "Signing out…" : "Sign out"}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </header>
  );
}
