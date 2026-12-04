import { Suspense, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { useSession } from "@/lib/auth-store";
import { useWorkspace } from "@/hooks/use-workspace";
import { ErrorBoundary } from "@/components/error-boundary";
import { WorkspaceSkeleton } from "@/components/loading/skeletons";
import { RealtimeSync } from "@/components/providers/realtime-sync";
import { AuthScreen } from "./auth-screen";
import { AuthCallback } from "./auth-callback";
import { SessionProvider } from "./session-context";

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
        <Loader2 className="size-3.5 animate-spin" />
        Checking your session…
      </span>
    </div>
  );
}

function WorkspaceGate({ children }: { children: ReactNode }) {
  useWorkspace();
  return (
    <>
      <RealtimeSync />
      {children}
    </>
  );
}

export function AuthGate({ children }: { children: ReactNode }) {
  const session = useSession();

  if (session === undefined) return <Splash />;
  if (!session && window.location.pathname === "/auth/callback") return <AuthCallback />;
  if (!session) return <AuthScreen />;

  return (
    <ErrorBoundary>
      <SessionProvider session={session}>
        <Suspense fallback={<WorkspaceSkeleton />}>
          <WorkspaceGate>{children}</WorkspaceGate>
        </Suspense>
      </SessionProvider>
    </ErrorBoundary>
  );
}
