import { ChevronRight, Trash2 } from "lucide-react";
import { useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttachmentUrl } from "@/hooks/use-attachment-url";
import type { Attachment } from "@/types/collab";
import { cn } from "@/lib/utils";
import { AttachmentPreviewDialog } from "./attachment-preview-dialog";
import { FileIcon, formatFileSize, getAttachmentKind, isImageAttachment } from "./file-icon";

interface AttachmentGridProps {
  attachments: Attachment[];
  onRemove?: (attachment: Attachment) => void;
  canRemove?: (attachment: Attachment) => boolean;
  compact?: boolean;
}

export function AttachmentGrid({
  attachments,
  onRemove,
  canRemove,
  compact = false,
}: AttachmentGridProps) {
  const [previewIndex, setPreviewIndex] = useState<number | null>(null);
  const images = attachments
    .map((attachment, index) => ({ attachment, index }))
    .filter(({ attachment }) => isImageAttachment(attachment));
  const files = attachments
    .map((attachment, index) => ({ attachment, index }))
    .filter(({ attachment }) => !isImageAttachment(attachment));

  if (attachments.length === 0) return null;

  return (
    <>
      {images.length > 0 ? (
        <div
          className={cn(
            "grid gap-2",
            compact ? "grid-cols-3 gap-1.5" : "grid-cols-2 sm:grid-cols-3",
          )}
        >
          {images.map(({ attachment, index }) => (
            <ImageTile
              key={attachment.id}
              attachment={attachment}
              onOpen={() => setPreviewIndex(index)}
              onRemove={
                onRemove && (!canRemove || canRemove(attachment))
                  ? () => onRemove(attachment)
                  : undefined
              }
              compact={compact}
            />
          ))}
        </div>
      ) : null}

      {files.length > 0 ? (
        <div className={cn("grid gap-2", compact ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2")}>
          {files.map(({ attachment, index }) => (
            <FileCard
              key={attachment.id}
              attachment={attachment}
              onOpen={() => setPreviewIndex(index)}
              onRemove={onRemove ? () => onRemove(attachment) : undefined}
            />
          ))}
        </div>
      ) : null}

      <AttachmentPreviewDialog
        key={`${previewIndex ?? "closed"}-${String(previewIndex !== null)}`}
        attachments={attachments}
        index={previewIndex ?? 0}
        open={previewIndex !== null}
        onOpenChange={(open) => {
          if (!open) setPreviewIndex(null);
        }}
      />
    </>
  );
}

function ImageTile({
  attachment,
  onOpen,
  onRemove,
  compact,
}: {
  attachment: Attachment;
  onOpen: () => void;
  onRemove?: () => void;
  compact: boolean;
}) {
  const { url, isLoading } = useAttachmentUrl(attachment.storagePath);
  const [failed, setFailed] = useState(false);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label={`Preview ${attachment.fileName}`}
      className={cn(
        "group relative cursor-pointer overflow-hidden rounded-lg border border-border/70 bg-muted text-left outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring/50",
        compact ? "aspect-square" : "aspect-[4/3]",
      )}
    >
      {url && !failed ? (
        <img
          src={url}
          alt={attachment.fileName}
          loading="lazy"
          onError={() => setFailed(true)}
          className="size-full object-cover transition-transform duration-200 group-hover:scale-[1.02]"
        />
      ) : isLoading ? (
        <Skeleton className="size-full rounded-none" />
      ) : (
        <span className="flex size-full items-center justify-center">
          <FileIcon attachment={attachment} className="size-10 bg-background/80" />
        </span>
      )}

      <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-gradient-to-t from-black/70 to-transparent px-2 pt-5 pb-1.5 text-[10px] font-medium text-white">
        {attachment.fileName}
      </span>

      {onRemove ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${attachment.fileName}`}
          className="absolute top-1.5 right-1.5 flex size-6 items-center justify-center rounded-md bg-black/55 text-white opacity-100 backdrop-blur-sm transition-colors hover:bg-black/75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/70 sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100"
        >
          <Trash2 className="size-3" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}

function FileCard({
  attachment,
  onOpen,
  onRemove,
}: {
  attachment: Attachment;
  onOpen: () => void;
  onRemove?: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpen();
        }
      }}
      aria-label={`Preview ${attachment.fileName}`}
      className="group/file flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg border border-border/70 bg-card p-2.5 text-left transition-colors outline-none hover:border-border hover:bg-muted/40 focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <FileIcon attachment={attachment} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-medium" title={attachment.fileName}>
          {attachment.fileName}
        </span>
        <span className="mt-0.5 block text-[10px] text-muted-foreground">
          {formatFileSize(attachment.sizeBytes)} · {getAttachmentKind(attachment).toUpperCase()}
        </span>
      </span>
      {onRemove ? (
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onRemove();
          }}
          aria-label={`Remove ${attachment.fileName}`}
          className="flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
        </button>
      ) : (
        <ChevronRight className="size-3.5 shrink-0 text-muted-foreground/60" aria-hidden="true" />
      )}
    </div>
  );
}
