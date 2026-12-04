import { createContext, useContext, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";

const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ session, children }: { session: Session; children: ReactNode }) {
  return <SessionContext.Provider value={session}>{children}</SessionContext.Provider>;
}

export function useAuthSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error("useAuthSession must be used inside an authenticated route.");
  return session;
}
