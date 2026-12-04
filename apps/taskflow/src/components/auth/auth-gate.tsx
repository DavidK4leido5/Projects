import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { AlertCircle, Loader2, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/lib/supabase";
import { setAuthSession, taskflowApi } from "@/lib/api";
import { hydrateStore } from "@/lib/data-store";
import { AuthScreen } from "./auth-screen";

function Splash({ label = "Loading your workspace…" }: { label?: string }) {
  return (
    <div
      className="flex min-h-svh flex-col items-center justify-center gap-3 bg-muted"
      role="status"
    >
      <span className="flex size-9 items-center justify-center rounded-xl bg-foreground text-[13px] font-semibold text-background">
        T
      </span>
      <span className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" />
        {label}
      </span>
    </div>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) setSession(data.session);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  if (session === undefined) return <Splash label="Checking your session…" />;
  if (!session) return <AuthScreen />;

  return <DataGate session={session}>{children}</DataGate>;
}

function DataGate({ session, children }: { session: Session; children: ReactNode }) {
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    setAuthSession(session);

    taskflowApi
      .bootstrap()
      .then((payload) => {
        if (!active) return;
        hydrateStore(payload);
        setState("ready");
      })
      .catch((error: unknown) => {
        if (!active) return;
        setMessage(error instanceof Error ? error.message : "Could not load your workspace.");
        setState("error");
      });

    return () => {
      active = false;
    };
  }, [attempt, session]);

  if (state === "loading") return <Splash />;

  if (state === "error") {
    return (
      <div className="flex min-h-svh items-center justify-center bg-muted px-4">
        <div className="w-full max-w-[420px] rounded-xl border border-border/80 bg-card p-6">
          <div className="mb-3 flex items-center gap-2 text-[13px] font-semibold">
            <AlertCircle className="size-4 text-destructive" />
            Could not load Taskflow
          </div>
          <p className="mb-5 text-[12px] leading-relaxed text-muted-foreground">{message}</p>
          <div className="flex gap-2">
            <Button
              onClick={() => {
                setState("loading");
                setAttempt((value) => value + 1);
              }}
              className="h-8 gap-1.5 text-[12px]"
            >
              <RefreshCw className="size-3.5" />
              Retry
            </Button>
            <Button
              variant="ghost"
              onClick={() => void supabase.auth.signOut()}
              className="h-8 text-[12px]"
            >
              Sign out
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return children;
}
