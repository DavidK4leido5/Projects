import { useState } from "react";
import { ChevronLeft, ChevronRight, FileWarning } from "lucide-react";
import { Document, Page, pdfjs } from "react-pdf";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

// react-pdf pins pdfjs-dist transitively; pnpm exposes it in the virtual store.
pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  "../../../../../../node_modules/.pnpm/node_modules/pdfjs-dist/build/pdf.worker.min.mjs",
  import.meta.url,
).toString();

export default function PdfViewer({ url }: { url: string }) {
  const [numPages, setNumPages] = useState(0);
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);

  if (error) {
    return (
      <ViewerMessage
        title="Could not open this PDF"
        message={error}
        icon={<FileWarning className="size-5" aria-hidden="true" />}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-auto bg-muted/40 px-3 py-4">
        <Document
          file={url}
          onLoadSuccess={({ numPages: nextNumPages }) => {
            setNumPages(nextNumPages);
            setPage(1);
          }}
          onLoadError={(pdfError) => setError(pdfError.message)}
          loading={<Skeleton className="mx-auto h-[70vh] w-full max-w-[760px] rounded-lg" />}
          error={
            <ViewerMessage
              title="Could not open this PDF"
              message="The file may be corrupted or unavailable."
              icon={<FileWarning className="size-5" aria-hidden="true" />}
            />
          }
          className="flex justify-center"
        >
          <Page
            pageNumber={page}
            width={760}
            className="max-w-full overflow-hidden rounded-sm shadow-sm [&_canvas]:!h-auto [&_canvas]:!w-full"
            loading={<Skeleton className="h-[70vh] w-[760px] max-w-full rounded-sm" />}
          />
        </Document>
      </div>

      {numPages > 0 ? (
        <div className="flex shrink-0 items-center justify-center gap-3 border-t border-border/70 px-3 py-2">
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Previous PDF page"
            disabled={page <= 1}
            onClick={() => setPage((current) => Math.max(1, current - 1))}
          >
            <ChevronLeft className="size-3.5" aria-hidden="true" />
          </Button>
          <span className="min-w-20 text-center text-[11px] tabular-nums text-muted-foreground">
            Page {page} of {numPages}
          </span>
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            aria-label="Next PDF page"
            disabled={page >= numPages}
            onClick={() => setPage((current) => Math.min(numPages, current + 1))}
          >
            <ChevronRight className="size-3.5" aria-hidden="true" />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

function ViewerMessage({
  title,
  message,
  icon,
}: {
  title: string;
  message: string;
  icon: React.ReactNode;
}) {
  return (
    <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center">
      <span className="text-muted-foreground">{icon}</span>
      <p className="text-[13px] font-medium">{title}</p>
      <p className="max-w-sm text-[12px] text-muted-foreground">{message}</p>
    </div>
  );
}
