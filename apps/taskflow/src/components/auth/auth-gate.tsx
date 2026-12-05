import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, Loader2, RefreshCw, LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { BootSkeleton } from "@/components/loading/skeletons";
import { RealtimeSync } from "@/components/providers/realtime-sync";
import { workspaceQueryOptions } from "@/lib/query-keys";
import { signOut, useSessionStore } from "@/stores/session-store";
import { AuthScreen } from "./auth-screen";
import { AuthCallback } from "./auth-callback";

/**
 * Session gate + workspace boot. This is the only place that decides whether
 * the routed app may mount:
 *
 * 1. session restore (session store, started in main.tsx),
 * 2. workspace bootstrap through the shared query options, without Suspense so
 *    failures are recoverable in place,
 * 3. only then mount RealtimeSync and the RouterProvider (as children).
 *
 * Route chunks are preloaded from the router module in parallel with step 2.
 */
function Splash() {
  return (
    <div
      className="flex min-h-svh flex-col items-center justify-center gap-3 bg-muted"
      role="status"
    >
      <span className="flex size-9 items-center justify-center rounded-xl bg-foreground text-[13px] font-semibold text-background">
        T
      </span>
      <span className="flex items-center gap-2 text-[12px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Checking your session…
      </span>
    </div>
  );
}

function BootError({
  message,
  retrying,
  onRetry,
}: {
  message: string;
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <div className="flex min-h-svh items-center justify-center bg-muted px-4 py-10">
      <div
        role="alert"
        className="w-full max-w-[420px] rounded-xl border border-border/80 bg-card p-6 text-center"
      >
        <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-destructive/10 text-destructive">
          <AlertTriangle className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-[15px] font-semibold tracking-tight">
          Could not load your workspace
        </h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
          {message || "The workspace request failed before anything could render."}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <Button
            onClick={onRetry}
            disabled={retrying}
            size="sm"
            className="h-8 gap-1.5 text-[12px]"
          >
            <RefreshCw
              className={retrying ? "size-3.5 animate-spin motion-reduce:animate-none" : "size-3.5"}
              aria-hidden="true"
            />
            {retrying ? "Retrying…" : "Retry"}
          </Button>
          <Button
            onClick={() => void signOut()}
            variant="outline"
            size="sm"
            className="h-8 gap-1.5 text-[12px]"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            Sign out
          </Button>
        </div>
      </div>
    </div>
  );
}

function WorkspaceGate({ userId, children }: { userId: string; children: ReactNode }) {
  const workspaceQuery = useQuery({
    ...workspaceQueryOptions(userId),
    enabled: Boolean(userId),
  });

  if (workspaceQuery.isPending) return <BootSkeleton />;

  if (workspaceQuery.isError) {
    const message = workspaceQuery.error instanceof Error ? workspaceQuery.error.message : "";
    return (
      <BootError
        message={message}
        retrying={workspaceQuery.isFetching}
        onRetry={() => void workspaceQuery.refetch()}
      />
    );
  }

  return (
    <>
      <RealtimeSync />
      {children}
    </>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const status = useSessionStore((state) => state.status);
  const userId = useSessionStore((state) => state.userId);

  if (status === "checking") return <Splash />;

  if (!userId) {
    const onCallback = window.location.pathname === "/auth/callback";
    return onCallback ? <AuthCallback /> : <AuthScreen />;
  }

  return (
    <WorkspaceGate key={userId} userId={userId}>
      {children}
    </WorkspaceGate>
  );
}
