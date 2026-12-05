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

function handleUnauthorized(): void {
  // Auth ownership lives in the session store. The lazy import keeps the
  // query layer free of a Supabase/React cycle.
  void import("@/stores/session-store")
    .then(({ handleUnauthorized }) => handleUnauthorized())
    .catch(() => {});
}

/** Background reads render their own inline errors; they never toast. */
function notifyQueryError(error: unknown): void {
  if (error instanceof ApiError && error.status === 401) handleUnauthorized();
}

/**
 * A mutation is a direct user action, so a permission failure deserves one
 * toast. The dedupe window stops React Query retries from stacking copies.
 */
function notifyMutationError(error: unknown): void {
  if (!(error instanceof ApiError)) return;
  if (error.status === 401) {
    handleUnauthorized();
    return;
  }
  if (error.status !== 403) return;

  const message = "You don't have permission to do that.";
  const now = Date.now();
  if (message === lastNotice && now - lastNoticeAt < NOTICE_DEDUPE_MS) return;
  lastNotice = message;
  lastNoticeAt = now;
  toast.error(message);
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: notifyQueryError }),
  mutationCache: new MutationCache({ onError: notifyMutationError }),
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
