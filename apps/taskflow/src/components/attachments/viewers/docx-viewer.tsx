import { useEffect, useRef, useState } from "react";
import { FileWarning } from "lucide-react";
import { renderAsync } from "docx-preview";
import { Skeleton } from "@/components/ui/skeleton";

export default function DocxViewer({ url }: { url: string }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const controller = new AbortController();
    const container = containerRef.current;

    async function load() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(url, { signal: controller.signal });
        if (!response.ok) throw new Error("The document could not be downloaded.");
        const buffer = await response.arrayBuffer();
        if (cancelled) return;
        if (!container) return;
        container.replaceChildren();
        await renderAsync(buffer, container, undefined, {
          className: "docx",
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
        });
        if (!cancelled) setLoading(false);
      } catch (cause) {
        if (cancelled || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "The document could not be opened.");
        setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
      controller.abort();
      container?.replaceChildren();
    };
  }, [url]);

  return (
    <div className="min-h-0 flex-1 overflow-auto bg-muted/40 p-3 sm:p-5">
      {error ? (
        <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
          <FileWarning className="size-5 text-muted-foreground" aria-hidden="true" />
          <p className="text-[13px] font-medium">Could not open this document</p>
          <p className="max-w-sm text-[12px] text-muted-foreground">{error}</p>
        </div>
      ) : (
        <>
          {loading ? (
            <Skeleton className="mx-auto h-[70vh] w-full max-w-[760px] rounded-lg" />
          ) : null}
          <div
            ref={containerRef}
            className="docx-preview mx-auto max-w-[900px] [&_.docx-wrapper]:bg-transparent [&_.docx-wrapper]:p-0 [&_.docx]:mx-auto [&_.docx]:shadow-sm"
            aria-label="Document preview"
          />
        </>
      )}
    </div>
  );
}
