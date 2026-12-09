import { lazy, Suspense, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  FileWarning,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  X,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttachmentUrl } from "@/hooks/use-attachment-url";
import type { Attachment } from "@/types/collab";
import { FileIcon, formatFileSize, getAttachmentKind } from "./file-icon";

const PdfViewer = lazy(() => import("./viewers/pdf-viewer"));
const DocxViewer = lazy(() => import("./viewers/docx-viewer"));
const XlsxViewer = lazy(() => import("./viewers/xlsx-viewer"));

interface AttachmentPreviewDialogProps {
  attachments: Attachment[];
  index: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function AttachmentPreviewDialog({
  attachments,
  index,
  open,
  onOpenChange,
}: AttachmentPreviewDialogProps) {
  const [current, setCurrent] = useState(index);

  const safeIndex = Math.min(Math.max(current, 0), Math.max(attachments.length - 1, 0));
  const attachment = attachments[safeIndex];
  if (!attachment) return null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(92svh,56rem)] w-[min(96vw,76rem)] max-w-none flex-col gap-0 overflow-hidden p-0 sm:max-w-none"
      >
        <DialogTitle className="sr-only">{attachment.fileName}</DialogTitle>
        <DialogDescription className="sr-only">
          Previewing attachment {safeIndex + 1} of {attachments.length}
        </DialogDescription>
        <PreviewContent
          key={attachment.id}
          attachment={attachment}
          position={safeIndex + 1}
          total={attachments.length}
          onClose={() => onOpenChange(false)}
          onPrevious={() => setCurrent((value) => Math.max(0, value - 1))}
          onNext={() => setCurrent((value) => Math.min(attachments.length - 1, value + 1))}
        />
      </DialogContent>
    </Dialog>
  );
}

function PreviewContent({
  attachment,
  position,
  total,
  onClose,
  onPrevious,
  onNext,
}: {
  attachment: Attachment;
  position: number;
  total: number;
  onClose: () => void;
  onPrevious: () => void;
  onNext: () => void;
}) {
  const { url, isLoading } = useAttachmentUrl(attachment.storagePath);

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === "ArrowLeft" && position > 1) {
      event.preventDefault();
      onPrevious();
    }
    if (event.key === "ArrowRight" && position < total) {
      event.preventDefault();
      onNext();
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col" onKeyDown={handleKeyDown}>
      <header className="flex shrink-0 items-center gap-2 border-b border-border/70 px-3 py-2.5">
        <FileIcon attachment={attachment} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-medium">{attachment.fileName}</p>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            {formatFileSize(attachment.sizeBytes)} · {position} of {total}
          </p>
        </div>
        {url ? (
          <a
            href={url}
            download={attachment.fileName}
            aria-label={`Download ${attachment.fileName}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <Download className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </a>
        ) : (
          <Button variant="outline" size="sm" disabled aria-label="Download unavailable">
            <Download className="size-3.5" aria-hidden="true" />
            <span className="hidden sm:inline">Download</span>
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onClose}
          aria-label="Close preview"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </header>

      <div className="relative flex min-h-0 flex-1 overflow-hidden">
        {position > 1 ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onPrevious}
            aria-label="Previous attachment"
            className="absolute top-1/2 left-2 z-10 -translate-y-1/2 bg-background/90 shadow-sm"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
        ) : null}
        {position < total ? (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={onNext}
            aria-label="Next attachment"
            className="absolute top-1/2 right-2 z-10 -translate-y-1/2 bg-background/90 shadow-sm"
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        ) : null}

        {isLoading ? (
          <div className="flex flex-1 items-center justify-center">
            <Loader2
              className="size-5 animate-spin text-muted-foreground"
              aria-label="Loading preview"
            />
          </div>
        ) : url ? (
          <AttachmentBody attachment={attachment} url={url} />
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
            <FileWarning className="size-5 text-muted-foreground" aria-hidden="true" />
            <p className="text-[13px] font-medium">Preview unavailable</p>
            <p className="max-w-sm text-[12px] text-muted-foreground">
              The signed link for this file could not be created.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function AttachmentBody({ attachment, url }: { attachment: Attachment; url: string }) {
  const kind = getAttachmentKind(attachment);

  if (kind === "image") {
    return <ImagePreview attachment={attachment} url={url} />;
  }

  if (kind === "pdf" || kind === "docx" || kind === "xlsx") {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <Suspense fallback={<ViewerSkeleton />}>
          {kind === "pdf" ? <PdfViewer url={url} /> : null}
          {kind === "docx" ? <DocxViewer url={url} /> : null}
          {kind === "xlsx" ? <XlsxViewer url={url} /> : null}
        </Suspense>
      </div>
    );
  }

  if (kind === "video") {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-black p-3">
        <video
          src={url}
          controls
          className="max-h-full max-w-full rounded-md"
          aria-label={attachment.fileName}
        >
          Your browser does not support video playback.
        </video>
      </div>
    );
  }

  if (kind === "audio") {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-4 p-6">
        <FileIcon attachment={attachment} className="size-16" />
        <audio src={url} controls className="w-full max-w-md" aria-label={attachment.fileName} />
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <FileIcon attachment={attachment} className="size-16" />
      <p className="text-[13px] font-medium">{attachment.fileName}</p>
      <p className="text-[12px] text-muted-foreground">
        This file type has no inline preview. Download it to open it.
      </p>
      <a
        href={url}
        download={attachment.fileName}
        className={buttonVariants({ variant: "outline", size: "sm" })}
      >
        <Download className="size-3.5" aria-hidden="true" />
        Download file
      </a>
    </div>
  );
}

function ImagePreview({ attachment, url }: { attachment: Attachment; url: string }) {
  const [zoom, setZoom] = useState(1);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center justify-end gap-1 border-b border-border/60 px-3 py-1.5">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Zoom out"
          disabled={zoom <= 1}
          onClick={() => setZoom((value) => Math.max(1, value - 0.25))}
        >
          <Minus className="size-3.5" aria-hidden="true" />
        </Button>
        <span className="min-w-10 text-center text-[10px] tabular-nums text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Zoom in"
          disabled={zoom >= 3}
          onClick={() => setZoom((value) => Math.min(3, value + 0.25))}
        >
          <Plus className="size-3.5" aria-hidden="true" />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Reset zoom"
          onClick={() => setZoom(1)}
        >
          <RotateCcw className="size-3.5" aria-hidden="true" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center overflow-auto bg-muted/40 p-4">
        <img
          src={url}
          alt={attachment.fileName}
          className="block max-h-full max-w-full rounded-md bg-background object-contain shadow-sm transition-transform"
          style={{ transform: `scale(${zoom})` }}
        />
      </div>
    </div>
  );
}

function ViewerSkeleton() {
  return (
    <div className="flex-1 p-4">
      <Skeleton className="mx-auto h-[70vh] w-full max-w-[760px] rounded-lg" />
    </div>
  );
}
