import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Link, useLocation, useNavigate, useRouteError } from "react-router-dom";
import { AlertTriangle, RefreshCw, RotateCcw, ShieldX, WifiOff } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { classifyRouteError, routeErrorMessage, type RouteErrorKind } from "@/lib/route-error";
import { cn } from "@/lib/utils";

/**
 * Route-level error surface. One component serves the root boundary (full page,
 * rendered when the shell itself fails) and per-leaf boundaries (inside the
 * shell, so chrome survives a broken page).
 *
 * Recovery actions depend on what failed:
 * - chunk: the deployed files changed; only a reload can fix that.
 * - 403/404: navigating somewhere valid is the fix, retrying is not.
 * - everything else: reset errored queries and revalidate the route instead of
 *   reloading the app (the "retry must not full-reload" rule).
 */
const COPY: Record<
  RouteErrorKind,
  { title: string; description: string; icon: typeof AlertTriangle }
> = {
  chunk: {
    title: "A new version is available",
    description:
      "This page could not be loaded because the app was updated. Reload to pick up the latest version.",
    icon: RefreshCw,
  },
  forbidden: {
    title: "Access denied",
    description:
      "Your account does not have permission to view this page. Ask a workspace admin if you think this is wrong.",
    icon: ShieldX,
  },
  "not-found": {
    title: "Page not found",
    description: "This page may have been moved, or the link is out of date.",
    icon: AlertTriangle,
  },
  unknown: {
    title: "Something went wrong",
    description:
      "This view could not be rendered. Try again, and reload the page if it keeps happening.",
    icon: WifiOff,
  },
};

export function RouteErrorPage({ scope = "leaf" }: { scope?: "root" | "leaf" }) {
  const error = useRouteError();
  const kind = classifyRouteError(error);
  const message = routeErrorMessage(error);
  const copy = COPY[kind];
  const Icon = copy.icon;
  const navigate = useNavigate();
  const location = useLocation();
  const queryClient = useQueryClient();
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    console.error("Taskflow route error", error);
  }, [error]);

  async function retry() {
    if (retrying) return;
    setRetrying(true);
    try {
      // Re-run failed reads without dropping cached data (a suspense query
      // reset would blank the shell), then re-enter the same URL. A same-path
      // replace navigation gives the router a new location key, which resets
      // its render error boundary even on routes without loaders. No reload.
      await queryClient.invalidateQueries();
      navigate(location.pathname + location.search + location.hash, { replace: true });
    } catch (retryError) {
      console.error("Taskflow route retry failed", retryError);
    } finally {
      setRetrying(false);
    }
  }

  const reload = () => window.location.reload();

  return (
    <div
      role="alert"
      className={cn(
        "flex items-center justify-center px-4 py-10",
        scope === "root" ? "min-h-svh bg-muted" : "min-h-[55svh] flex-1",
      )}
    >
      <div className="w-full max-w-[440px] rounded-xl border border-border/80 bg-card p-6 text-center">
        <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <Icon className="size-5" aria-hidden="true" />
        </span>
        <h1 className="mt-3 text-[15px] font-semibold tracking-tight">{copy.title}</h1>
        <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{copy.description}</p>

        {kind === "unknown" && message ? (
          <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-left text-[11px] leading-relaxed break-words text-muted-foreground">
            {message}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          {kind === "chunk" ? (
            <Button onClick={reload} size="sm" className="h-8 gap-1.5 text-[12px]">
              <RefreshCw className="size-3.5" aria-hidden="true" />
              Reload page
            </Button>
          ) : null}

          {kind === "unknown" ? (
            <>
              <Button
                onClick={() => void retry()}
                disabled={retrying}
                size="sm"
                className="h-8 gap-1.5 text-[12px]"
              >
                <RotateCcw
                  className={cn("size-3.5", retrying && "animate-spin motion-reduce:animate-none")}
                  aria-hidden="true"
                />
                {retrying ? "Trying again…" : "Try again"}
              </Button>
              <Button
                onClick={reload}
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-[12px]"
              >
                <RefreshCw className="size-3.5" aria-hidden="true" />
                Reload page
              </Button>
            </>
          ) : null}

          <Link
            to="/boards"
            className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "h-8 text-[12px]")}
          >
            {scope === "root" ? "Back to Taskflow" : "Back to boards"}
          </Link>
        </div>
      </div>
    </div>
  );
}
