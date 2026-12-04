import { Suspense, lazy, useLayoutEffect, type CSSProperties } from "react";
import { Outlet } from "react-router-dom";
import { AppSidebar } from "@/components/layout/app-sidebar";
import { Breadcrumbs, useRouteMeta } from "@/components/layout/breadcrumbs";
import { CommandMenuProvider, CommandMenuTrigger } from "@/components/layout/command-menu";
import { MobileBottomNav } from "@/components/layout/mobile-bottom-nav";
import { MobileTopBar } from "@/components/layout/mobile-top-bar";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { ErrorBoundary } from "@/components/error-boundary";
import { PageSkeleton } from "@/components/loading/skeletons";

const CommentsDrawer = lazy(() =>
  import("@/components/comments/comments-drawer").then((module) => ({
    default: module.CommentsDrawer,
  })),
);

export function AppShell() {
  const { title } = useRouteMeta();

  useLayoutEffect(() => {
    document.title = `${title} | Taskflow`;
  }, [title]);

  return (
    <CommandMenuProvider>
      <SidebarProvider
        className="bg-muted dark:bg-background"
        style={{ "--sidebar-width": "15rem" } as CSSProperties}
      >
        <div className="hidden lg:block">
          <AppSidebar />
        </div>

        <SidebarInset className="flex min-h-svh min-w-0 flex-1 flex-col bg-card lg:my-2 lg:mr-2 lg:ml-2 lg:h-[calc(100svh-1rem)] lg:min-h-0 lg:overflow-hidden lg:rounded-xl lg:border lg:border-border/80">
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
              <ErrorBoundary>
                <Suspense fallback={<PageSkeleton />}>
                  <Outlet />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        </SidebarInset>

        <MobileBottomNav />

        <Suspense fallback={null}>
          <CommentsDrawer />
        </Suspense>
      </SidebarProvider>
    </CommandMenuProvider>
  );
}
