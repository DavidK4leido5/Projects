import { useQuery } from "@tanstack/react-query";
import { attachmentUrlQueryOptions } from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";

export { attachmentUrlKey } from "@/lib/query-keys";

export function useAttachmentUrl(storagePath?: string | null) {
  const userId = useSessionUserId();
  const enabled = Boolean(storagePath);

  const query = useQuery({
    ...attachmentUrlQueryOptions(storagePath ?? "", userId),
    enabled,
    retry: 1,
  });

  return {
    url: query.data ?? null,
    loading: query.isLoading,
    isLoading: query.isLoading,
    error: query.error,
  };
}
