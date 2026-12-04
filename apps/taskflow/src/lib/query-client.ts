import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ApiError } from "./api";

let lastNotice = "";
let lastNoticeAt = 0;

function notifyAccessError(error: unknown) {
  if (!(error instanceof ApiError)) return;
  if (error.status !== 403 && error.status !== 404) return;

  const message =
    error.status === 403
      ? "You don't have permission to do that."
      : "That item is no longer available.";
  const now = Date.now();
  if (message === lastNotice && now - lastNoticeAt < 1500) return;
  lastNotice = message;
  lastNoticeAt = now;
  toast.error(message);

  void queryClient.invalidateQueries({ queryKey: ["workspace"] });
}

export const queryClient = new QueryClient({
  queryCache: new QueryCache({ onError: notifyAccessError }),
  mutationCache: new MutationCache({ onError: notifyAccessError }),
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      gcTime: 5 * 60_000,
      retry: 1,
      refetchOnWindowFocus: false,
      throwOnError: true,
    },
    mutations: {
      retry: 0,
    },
  },
});
