import { FileText, ImageIcon, Loader2, Paperclip, RotateCcw, X } from "lucide-react";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useAttachmentUploader } from "@/hooks/use-collab";
import type { AttachmentDescriptor } from "@/lib/collab-api";
import { formatFileSize } from "@/lib/collab-utils";
import { cn } from "@/lib/utils";
import { EmojiPicker } from "./emoji-picker";

type DraftStatus = "uploading" | "ready" | "error";

interface DraftAttachment {
  key: string;
  file: File;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  previewUrl?: string;
  descriptor?: AttachmentDescriptor;
  status: DraftStatus;
  error?: string;
}

export interface ComposerAttachmentsHandle {
  addFiles: (files: File[]) => void;
}

interface ComposerAttachmentsProps {
  taskId: string;
  boardId: string;
  disabled?: boolean;
  onChange: (attachments: AttachmentDescriptor[]) => void;
  onUploadingChange?: (uploading: boolean) => void;
  onEmoji: (emoji: string) => void;
  onMention: () => void;
}

function createDraft(file: File): DraftAttachment {
  return {
    key: crypto.randomUUID(),
    file,
    fileName: file.name,
    mimeType: file.type,
    sizeBytes: file.size,
    previewUrl:
      file.type.startsWith("image/") && typeof URL.createObjectURL === "function"
        ? URL.createObjectURL(file)
        : undefined,
    status: "uploading",
  };
}

export const ComposerAttachments = forwardRef<ComposerAttachmentsHandle, ComposerAttachmentsProps>(
  function ComposerAttachments(
    { taskId, boardId, disabled, onChange, onUploadingChange, onEmoji, onMention },
    ref,
  ) {
    const inputRef = useRef<HTMLInputElement>(null);
    const draftsRef = useRef<DraftAttachment[]>([]);
    const [drafts, setDrafts] = useState<DraftAttachment[]>([]);
    const { uploadFiles, isUploading } = useAttachmentUploader();

    draftsRef.current = drafts;

    useEffect(() => {
      onChange(
        drafts
          .filter((draft) => draft.status === "ready" && draft.descriptor)
          .map((draft) => draft.descriptor as AttachmentDescriptor),
      );
    }, [drafts, onChange]);

    useEffect(() => {
      onUploadingChange?.(isUploading || drafts.some((draft) => draft.status === "uploading"));
    }, [drafts, isUploading, onUploadingChange]);

    useEffect(() => {
      return () => {
        for (const draft of draftsRef.current) {
          if (draft.previewUrl) URL.revokeObjectURL(draft.previewUrl);
        }
      };
    }, []);

    const runUpload = useCallback(
      async (entries: DraftAttachment[]) => {
        if (entries.length === 0) return;
        try {
          const descriptors = await uploadFiles(
            entries.map((entry) => entry.file),
            { boardId, taskId },
          );
          setDrafts((current) =>
            current.map((draft) => {
              const index = entries.findIndex((entry) => entry.key === draft.key);
              const descriptor = descriptors[index];
              if (!descriptor) return draft;
              return { ...draft, descriptor, status: "ready", error: undefined };
            }),
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "Upload failed";
          toast.error(message);
          setDrafts((current) =>
            current.map((draft) =>
              entries.some((entry) => entry.key === draft.key)
                ? { ...draft, status: "error", error: message }
                : draft,
            ),
          );
        }
      },
      [boardId, taskId, uploadFiles],
    );

    const addFiles = useCallback(
      (files: File[]) => {
        if (disabled || files.length === 0) return;
        const entries = files.map(createDraft);
        setDrafts((current) => [...current, ...entries]);
        void runUpload(entries);
      },
      [disabled, runUpload],
    );

    useImperativeHandle(ref, () => ({ addFiles }), [addFiles]);

    function removeDraft(key: string) {
      setDrafts((current) => {
        const target = current.find((draft) => draft.key === key);
        if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
        return current.filter((draft) => draft.key !== key);
      });
    }

    function retryDraft(draft: DraftAttachment) {
      setDrafts((current) =>
        current.map((item) =>
          item.key === draft.key ? { ...item, status: "uploading", error: undefined } : item,
        ),
      );
      void runUpload([draft]);
    }

    return (
      <div className="min-w-0">
        {drafts.length > 0 ? (
          <div className="mb-1.5 flex flex-wrap gap-1.5" aria-label="Pending attachments">
            {drafts.map((draft) => (
              <div
                key={draft.key}
                className={cn(
                  "flex min-w-0 max-w-full items-center gap-1.5 rounded-md border border-border/70 bg-muted/50 px-1.5 py-1",
                  draft.status === "error" && "border-destructive/30 bg-destructive/5",
                )}
              >
                {draft.previewUrl ? (
                  <img
                    src={draft.previewUrl}
                    alt=""
                    className="size-7 shrink-0 rounded object-cover"
                  />
                ) : (
                  <span className="flex size-7 shrink-0 items-center justify-center rounded bg-background text-muted-foreground">
                    {draft.mimeType.startsWith("image/") ? (
                      <ImageIcon className="size-3.5" aria-hidden="true" />
                    ) : (
                      <FileText className="size-3.5" aria-hidden="true" />
                    )}
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block max-w-40 truncate text-[10px] font-medium">
                    {draft.fileName}
                  </span>
                  <span className="block text-[9px] text-muted-foreground">
                    {draft.status === "uploading"
                      ? "Uploading…"
                      : draft.status === "error"
                        ? (draft.error ?? "Upload failed")
                        : formatFileSize(draft.sizeBytes)}
                  </span>
                </span>
                {draft.status === "uploading" ? (
                  <Loader2
                    className="size-3 shrink-0 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                ) : null}
                {draft.status === "error" ? (
                  <button
                    type="button"
                    onClick={() => retryDraft(draft)}
                    aria-label={"Retry " + draft.fileName}
                    className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                  >
                    <RotateCcw className="size-3" aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => removeDraft(draft.key)}
                  aria-label={"Remove " + draft.fileName}
                  className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-0.5">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/plain,text/markdown,text/csv,application/zip"
            className="sr-only"
            aria-label="Attach files"
            disabled={disabled}
            onChange={(event) => {
              addFiles(Array.from(event.target.files ?? []));
              event.target.value = "";
            }}
          />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={disabled}
            onClick={() => inputRef.current?.click()}
            aria-label="Attach files"
            title="Attach files"
            className="text-muted-foreground"
          >
            <Paperclip aria-hidden="true" />
          </Button>
          <EmojiPicker onSelect={onEmoji} disabled={disabled} />
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            disabled={disabled}
            onClick={onMention}
            aria-label="Mention a member"
            title="Mention"
            className="text-muted-foreground"
          >
            <span className="text-[13px] font-medium leading-none">@</span>
          </Button>
        </div>
      </div>
    );
  },
);
