import { create } from "zustand";
import type { Session } from "@supabase/supabase-js";
import { setAccessToken } from "@/lib/api";
import { resetClientState, type ResetReason } from "@/lib/reset-app-state";
import { supabase } from "@/lib/supabase";
import { useAppStore } from "./app-store";

/**
 * Auth session state. This is the only place that subscribes to Supabase Auth
 * (StrictMode double-mounts are no-ops thanks to the started guard), and the
 * only writer of the API transport token.
 *
 * Only session identity is stored here. Profile/role data belongs to queries.
 */
export type SessionStatus = "checking" | "authenticated" | "anonymous";

export interface SessionStoreState {
  status: SessionStatus;
  session: Session | null;
  userId: string | null;
}

export const useSessionStore = create<SessionStoreState>(() => ({
  status: "checking",
  session: null,
  userId: null,
}));

let started = false;

function commitSession(session: Session | null): void {
  const userId = session?.user.id ?? null;
  useSessionStore.setState({
    status: session ? "authenticated" : "anonymous",
    session,
    userId,
  });
  setAccessToken(session?.access_token ?? null);
  // Drafts persisted under the old flat key were waiting for the first identity.
  if (userId) useAppStore.getState().adoptLegacyDrafts(userId);
}

function reasonForChange(nextUserId: string | null): ResetReason {
  return nextUserId ? "auth-switch" : "logout";
}

/**
 * Single entry point for auth events. On identity change the client cache is
 * reset before the new session is written, so no query can read the previous
 * user's data with the new user's token.
 */
export function applySession(session: Session | null): void {
  const previousUserId = useSessionStore.getState().userId;
  const nextUserId = session?.user.id ?? null;
  if (nextUserId !== previousUserId) {
    resetClientState(reasonForChange(nextUserId), previousUserId);
  }
  commitSession(session);
}

export function markAnonymous(): void {
  applySession(null);
}

export async function signOut(): Promise<void> {
  const previousUserId = useSessionStore.getState().userId;
  resetClientState("logout", previousUserId);
  commitSession(null);
  await supabase.auth.signOut();
}

/**
 * 401 reaction. Resets client state, drops the session locally, and signs the
 * persisted Supabase session out. Guarded so a burst of 401s resets only once.
 */
export function handleUnauthorized(): void {
  const previousUserId = useSessionStore.getState().userId;
  if (!previousUserId) return;
  resetClientState("unauthorized", previousUserId);
  commitSession(null);
  void supabase.auth.signOut();
}

export function isSessionStarted(): boolean {
  return started;
}

/** Idempotent under StrictMode and repeated calls. */
export function ensureSessionStarted(): void {
  if (started) return;
  started = true;

  supabase.auth.onAuthStateChange((_event, session) => {
    applySession(session);
  });

  void supabase.auth.getSession().then(({ data }) => {
    applySession(data.session);
  });
}

/** Authenticated user id; throws the same message the old hooks threw. */
export function useSessionUserId(): string {
  const userId = useSessionStore((state) => state.userId);
  if (!userId) throw new Error("Your session has expired. Sign in again.");
  return userId;
}

export function useSessionStatus(): SessionStatus {
  return useSessionStore((state) => state.status);
}
