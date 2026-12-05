import type { Session } from "@supabase/supabase-js";
import { useEffect } from "react";
import { ensureSessionStarted, useSessionStore } from "@/stores/session-store";

/**
 * @deprecated Use the session store directly (useSessionStore / useSessionUserId).
 *
 * Compatibility adapter for AuthGate and RealtimeSync, which still expect the
 * old useSession() contract: undefined while the session is being restored,
 * null when signed out, Session when signed in.
 */
export type SessionState = Session | null | undefined;

export function useSession(): SessionState {
  useEffect(() => {
    ensureSessionStarted();
  }, []);

  const status = useSessionStore((state) => state.status);
  const session = useSessionStore((state) => state.session);
  return status === "checking" ? undefined : session;
}
