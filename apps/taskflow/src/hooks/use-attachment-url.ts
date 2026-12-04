import { useQuery } from "@tanstack/react-query";
import { setAuthSession } from "@/lib/api";
import { useSession } from "@/lib/auth-store";
import { createSignedAttachmentUrl } from "@/lib/collab-api";

export const attachmentUrlKey = (storagePath: string, userId: string) =>
  ["attachment-url", storagePath, userId] as const;

export function useAttachmentUrl(storagePath?: string | null) {
  const session = useSession();
  const userId = session?.user.id ?? "anonymous";
  const enabled = Boolean(storagePath && session);

  const query = useQuery({
    queryKey: attachmentUrlKey(storagePath ?? "", userId),
    queryFn: async () => {
      setAuthSession(session ?? null);
      return createSignedAttachmentUrl(storagePath as string);
    },
    enabled,
    staleTime: 50 * 60_000,
    gcTime: 60 * 60_000,
    retry: 1,
  });

  return {
    url: query.data ?? null,
    loading: query.isLoading,
    isLoading: query.isLoading,
    error: query.error,
  };
}
