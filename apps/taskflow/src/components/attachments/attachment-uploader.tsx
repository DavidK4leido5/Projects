import { useRef, useState, type DragEvent } from "react";
import { Loader2, Paperclip, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAttachmentUploader } from "@/hooks/use-collab";
import { validateAttachmentFile, type AttachmentDescriptor } from "@/lib/collab-api";
import { cn } from "@/lib/utils";

const ACCEPTED_TYPES =
  "image/jpeg,image/png,image/webp,image/gif,application/pdf,application/msword," +
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document," +
  "application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet," +
  "application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation," +
  "text/plain,text/markdown,text/csv,application/zip,video/mp4,video/webm,audio/webm,audio/mpeg,audio/mp4,audio/wav";

export interface AttachmentUploaderProps {
  boardId: string;
  taskId: string;
  onUploaded?: (attachments: AttachmentDescriptor[]) => void;
  disabled?: boolean;
  compact?: boolean;
  label?: string;
}

export function AttachmentUploader({
  boardId,
  taskId,
  onUploaded,
  disabled = false,
  compact = false,
  label = "Attach files",
}: AttachmentUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const { uploadFiles, isUploading } = useAttachmentUploader();

  async function processFiles(fileList: FileList | File[]) {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    const valid: File[] = [];
    for (const file of files) {
      const error = validateAttachmentFile(file);
      if (error) toast.error(`${file.name}: ${error}`);
      else valid.push(file);
    }
    if (valid.length === 0) return;

    try {
      const uploaded = await uploadFiles(valid, { boardId, taskId });
      onUploaded?.(uploaded);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "The upload failed.");
    }
  }

  function handleInputChange(event: React.ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (files) void processFiles(files);
    event.target.value = "";
  }

  function handleDragOver(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    if (!disabled && !isUploading) setDragging(true);
  }

  function handleDragLeave(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled || isUploading) return;
    void processFiles(event.dataTransfer.files);
  }

  const busy = disabled || isUploading;

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={ACCEPTED_TYPES}
        className="sr-only"
        tabIndex={-1}
        onChange={handleInputChange}
        aria-label={label}
      />

      {compact ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={() => inputRef.current?.click()}
          disabled={busy}
          aria-label={label}
          title={label}
          className="text-muted-foreground"
        >
          {isUploading ? (
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Paperclip className="size-4" aria-hidden="true" />
          )}
        </Button>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={cn(
            "flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-border/80 bg-muted/20 px-4 py-5 text-center transition-colors",
            dragging && "border-foreground/30 bg-muted/50",
            busy && "opacity-60",
          )}
        >
          {isUploading ? (
            <Loader2 className="size-4 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : (
            <UploadCloud className="size-4 text-muted-foreground" aria-hidden="true" />
          )}
          <p className="text-[12px] text-muted-foreground">
            {isUploading ? "Uploading…" : "Drag files here or"}{" "}
            {!isUploading ? (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={busy}
                className="font-medium text-foreground underline-offset-2 hover:underline focus-visible:rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none"
              >
                browse
              </button>
            ) : null}
          </p>
          <p className="text-[10px] text-muted-foreground/80">
            Images up to 10 MB, files up to 25 MB
          </p>
        </div>
      )}
    </>
  );
}
