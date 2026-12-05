import { useAppStore } from "@/stores/app-store";
import { clearAccessToken } from "./api";
import { queryClient } from "./query-client";

/**
 * One reset path for logout, 401, and identity changes. Order matters:
 * - bump the pending epoch first so late mutation settlements are ignored
 * - drop queries and mutations so no previous-user data can render again
 * - scrub per-user local state (drafts) and transient UI
 * - keep durable chrome preferences (sidebar, board views) untouched
 * - clear the transport token last
 */
export type ResetReason = "logout" | "unauthorized" | "auth-switch";

export function resetClientState(_reason: ResetReason, userId: string | null = null): void {
  const store = useAppStore.getState();

  // 1. Fence off in-flight optimistic work.
  store.resetPending();

  // 2. Remove all server cache and in-flight mutations.
  void queryClient.cancelQueries();
  queryClient.getMutationCache().clear();
  queryClient.clear();

  // 3. Per-user local state. Shell/board prefs intentionally survive.
  if (userId) store.clearDraftsForUser(userId);
  store.closeComments();
  store.closeCommandPalette();

  // 4. Transport credential. The caller drops the auth session itself.
  clearAccessToken();
}
