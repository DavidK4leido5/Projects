import { useMemo } from "react";
import { useLocation, useNavigate, useParams as useRouterParams } from "react-router-dom";
import { useRoutePrefetch } from "@/lib/route-prefetch";

// Route definitions guarantee these params exist; mirror Next's typed useParams.
export function useParams<T extends Record<string, string | undefined>>(): T {
  return useRouterParams() as T;
}

export function usePathname(): string {
  return useLocation().pathname;
}

/**
 * Small navigation adapter over the data router. Programmatic pushes warm the
 * destination the same way link intent does, so a router.push from a menu or a
 * keyboard shortcut does not pay a cold chunk load on arrival.
 */
export function useRouter() {
  const navigate = useNavigate();
  const prefetch = useRoutePrefetch();

  return useMemo(
    () => ({
      push: (href: string) => {
        prefetch(href);
        navigate(href);
      },
      replace: (href: string) => {
        prefetch(href);
        navigate(href, { replace: true });
      },
      back: () => navigate(-1),
      refresh: () => window.location.reload(),
    }),
    [navigate, prefetch],
  );
}
