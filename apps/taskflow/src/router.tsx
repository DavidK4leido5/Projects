import type { ComponentType } from "react";
import { Outlet, createBrowserRouter, redirect, type RouteObject } from "react-router-dom";
import { AuthCallback } from "@/components/auth/auth-callback";
import { RouteErrorPage } from "@/components/errors/route-error-page";
import { AppShell } from "@/components/layout/app-shell";
import { BootSkeleton } from "@/components/loading/skeletons";
import { AccessDenied } from "@/components/permissions";
import { usePermissions } from "@/hooks/use-permissions";
import { preloadRouteModule, routeKeyForPath } from "@/lib/prefetch";
import NotFoundPage from "@/pages/not-found";

/**
 * Data router. Created at module scope, once, outside React:
 * - every leaf page is loaded through route.lazy, so the shell bundle never
 *   contains page code;
 * - the shell is a single layout route, so sidebar/chrome persist across
 *   navigations;
 * - each leaf gets its own errorElement, so a broken page keeps the shell;
 * - the current path's chunk is preloaded immediately, in parallel with the
 *   session/workspace boot in AuthGate, instead of waiting for the router to
 *   mount after bootstrap.
 */

type PageModule = { default: ComponentType };

/**
 * Renders a route whose chunk failed. Throwing during render routes the failure
 * through React Router's render ErrorBoundary (the route's ErrorBoundary), where
 * RouteErrorPage classifies it as a chunk failure. A rejected lazy() promise is
 * NOT surfaced that way: the data router records it with an undefined error and
 * the outlet renders blank.
 */
function RouteChunkLoadError({ error }: { error: unknown }): never {
  throw error;
}

const lazyPage = (load: () => Promise<PageModule>) => async () => {
  try {
    return { Component: (await load()).default };
  } catch (error) {
    return { Component: () => <RouteChunkLoadError error={error} /> };
  }
};

function RootRouteError() {
  return <RouteErrorPage scope="root" />;
}

function LeafRouteError() {
  return <RouteErrorPage scope="leaf" />;
}

/** 403 surface for the admin area, rendered inside the shell. */
function RequireAdminRoute() {
  const { isAdmin } = usePermissions();

  if (!isAdmin) {
    return (
      <AccessDenied
        title="Admins only"
        description="Only workspace admins can manage users and roles."
      />
    );
  }

  return <Outlet />;
}

const routes: RouteObject[] = [
  {
    path: "/",
    element: <AppShell />,
    ErrorBoundary: RootRouteError,
    hydrateFallbackElement: <BootSkeleton />,
    children: [
      { index: true, loader: () => redirect("/boards") },
      { path: "auth/callback", element: <AuthCallback /> },
      {
        path: "boards",
        lazy: lazyPage(() => import("@/pages/boards")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "boards/:boardId",
        lazy: lazyPage(() => import("@/pages/board")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "boards/:boardId/tasks/:taskId",
        lazy: lazyPage(() => import("@/pages/task")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "my-tasks",
        lazy: lazyPage(() => import("@/pages/my-tasks")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "inbox",
        lazy: lazyPage(() => import("@/pages/inbox")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "profile",
        lazy: lazyPage(() => import("@/pages/profile")),
        ErrorBoundary: LeafRouteError,
      },
      {
        path: "admin/users",
        element: <RequireAdminRoute />,
        children: [
          {
            index: true,
            lazy: lazyPage(() => import("@/pages/admin-users")),
            ErrorBoundary: LeafRouteError,
          },
        ],
      },
      { path: "*", element: <NotFoundPage /> },
    ],
  },
];

const initialRoute = routeKeyForPath(window.location.pathname);
if (initialRoute) void preloadRouteModule(initialRoute).catch(() => {});

export const router = createBrowserRouter(routes);
