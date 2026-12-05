import { Suspense, lazy, useEffect, useLayoutEffect, type CSSProperties } from "react";
import { Outlet, useNavigation } from "react-router-dom";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Breadcrumbs, useRouteMeta } from "@/components/layout/breadcrumbs";
import { CommandMenu, CommandMenuTrigger } from "@/components/layout/command-menu";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { MobileTopBar } from "@/components/layout/mobile-top-bar";
import { NavigationProgressBar, useDelayedFlag } from "@/components/layout/navigation-pending";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ErrorBoundary } from "@/components/error-boundary";
import { RouteSkeleton } from "@/components/loading/route-skeletons";
import { usePathname } from "@/lib/navigation";
import { scheduleIdle } from "@/lib/prefetch";
import { warmCoreRouteModules } from "@/lib/route-prefetch";
import { routeSkeletonKindForPath } from "@/lib/route-skeletons";
import { useAppStore } from "@/stores/app-store";

const CommentsDrawer = lazy(() =>
  import("@/components/comments/comments-drawer").then((module) => ({
    default: module.CommentsDrawer,
  })),
);

/**
 * Persistent route layout. Mounted once by the router and reused across leaves:
 * - sidebar/header/mobile chrome never unmount on navigation;
 * - pending work shows a 2px bar immediately and the destination-shaped
 *   skeleton after a short delay (router state, never a store);
 * - the comments drawer chunk only loads once a task actually opens it;
 * - the local boundary resets on pathname change; route failures themselves are
 *   handled by each leaf's errorElement.
 */
export function AppShell() {
  const pathname = usePathname();
  const { title } = useRouteMeta();
  const navigation = useNavigation();
  const sidebarOpen = useAppStore((state) => state.shell.sidebarOpen);
  const setSidebarOpen = useAppStore((state) => state.setSidebarOpen);
  const openTaskId = useAppStore((state) => state.comments.openTaskId);

  const pending = navigation.state !== "idle";
  const pendingPath = pending ? (navigation.location?.pathname ?? null) : null;
  const pendingKind = pendingPath ? routeSkeletonKindForPath(pendingPath) : null;
  const showSkeleton = useDelayedFlag(pendingKind !== null);

  useLayoutEffect(() => {
    document.title = `${title} | Taskflow`;
  }, [title]);

  // Warm the remaining core page chunks once the first paint is safe.
  useEffect(() => scheduleIdle(() => warmCoreRouteModules()), []);

  return (
    <SidebarProvider
      open={sidebarOpen}
      onOpenChange={setSidebarOpen}
      className="bg-muted dark:bg-background"
      style={{ "--sidebar-width": "15rem" } as CSSProperties}
    >
      <NavigationProgressBar active={pending} />

      <div className="hidden lg:block">
        <AppSidebar />
      </div>

      <SidebarInset
        aria-busy={pending}
        className="flex min-h-svh min-w-0 flex-1 flex-col bg-card lg:my-2 lg:mr-2 lg:ml-2 lg:h-[calc(100svh-1rem)] lg:min-h-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-border/80"
      >
        <MobileTopBar />

        <header className="hidden shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4 py-2 lg:flex">
          <Breadcrumbs />
          <div className="flex shrink-0 items-center gap-1">
            <CommandMenuTrigger />
            <ThemeToggle />
          </div>
        </header>

        <div className="flex min-h-0 flex-1 flex-col overflow-x-clip px-3 pt-3 pb-[calc(5rem+env(safe-area-inset-bottom))] sm:px-4 lg:overflow-y-auto lg:px-5 lg:pt-4 lg:pb-5">
          <div className="mx-auto flex w-full max-w-[1440px] flex-1 flex-col lg:min-h-0">
            {showSkeleton && pendingPath ? (
              <RouteSkeleton pathname={pendingPath} />
            ) : (
              <ErrorBoundary resetKey={pathname}>
                <Outlet />
              </ErrorBoundary>
            )}
          </div>
        </div>
      </SidebarInset>

      <MobileBottomNav />
      <CommandMenu />

      {openTaskId ? (
        <ErrorBoundary resetKey={`${pathname}:${openTaskId}`} fallback={null}>
          <Suspense fallback={null}>
            <CommentsDrawer />
          </Suspense>
        </ErrorBoundary>
      ) : null}
    </SidebarProvider>
  );
}
