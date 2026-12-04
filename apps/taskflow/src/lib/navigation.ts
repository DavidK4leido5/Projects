import { useLocation, useNavigate, useParams as useRouterParams } from "react-router-dom";

// Route definitions guarantee these params exist; mirror Next's typed useParams.
export function useParams<T extends Record<string, string | undefined>>(): T {
  return useRouterParams() as T;
}

export function usePathname(): string {
  return useLocation().pathname;
}

export function useRouter() {
  const navigate = useNavigate();

  return {
    push: (href: string) => navigate(href),
    replace: (href: string) => navigate(href, { replace: true }),
    back: () => navigate(-1),
    refresh: () => window.location.reload(),
  };
}
