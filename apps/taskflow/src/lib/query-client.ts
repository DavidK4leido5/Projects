import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "./api";

/**
 * Retry policy: client errors are final, transport/5xx errors get exactly one
 * retry. 401 is handled as an auth event, not retried.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) return false;
  const status = error instanceof ApiError ? error.status : 0;
  if (status >= 400 && status < 500) return false;
  return true;
}

let lastNotice = "";
let lastNoticeAt = 0;
const NOTICE_DEDUPE_MS = 1500;

function notifyAccessError(error: unknown): void {
  if (!(error instanceof ApiError)) return;

  if (error.status === 401) {
    // Auth ownership lives in the session store. The lazy import keeps the
    // query layer free of a Supabase/React cycle.
    void import("@/stores/session-store")
      .then(({ handleUnauthorized }) => handleUnauthorized())
      .catch(() => {});
    return;
  }

  // Never invalidate from an error handler: a repeating 403 used to trigger a
  // refetch loop. Just surface the failure once.
  // 404s are rendered inline by the page/drawer that owns the resource. A
  // global toast turns background refetches of a just-deleted task into
  // repeated popups, so only permission failures surface here.
  if (error.status !== 403) return;

  const message = "You don't have permission to do that.";
  const now = Date.now();
  if (message === lastNotice && now - lastNoticeAt < NOTICE_DEDUPE_MS) return;
  lastNotice = message;
  lastNoticeAt = now;
  toast.error(message);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: notifyAccessError }),
  mutationCache: new MutationCache({ onError: notifyAccessError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: shouldRetryQuery,
      refetchOnWindowFocus: false,
      throwOnError: false,
    },
    mutations: {
      retry: 0,
    },
  },
});
