import {
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type ReactNode,
} from "react";
import {
  Bold,
  Code2,
  Heading2,
  ImagePlus,
  Italic,
  Link2,
  List,
  ListOrdered,
  Loader2,
  Quote,
  Table2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { deleteAttachmentFile, registerDescriptionImage } from "@/lib/collab-api";
import { useAttachmentUploader } from "@/hooks/use-collab";
import { resolveAttachmentMimeType, validateAttachmentFile } from "@/lib/collab-api";
import { attachmentMarkdownRef, markdownImageAlt } from "@/lib/markdown";
import { cn } from "@/lib/utils";
import { TaskMarkdown } from "./task-markdown";

interface TaskMarkdownEditorProps {
  value: string;
  onChange: (value: string) => void;
  boardId: string;
  taskId: string;
  onSave: () => void;
  onCancel: () => void;
}

export function TaskMarkdownEditor({
  value,
  onChange,
  boardId,
  taskId,
  onSave,
  onCancel,
}: TaskMarkdownEditorProps) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState(false);
  const [dragging, setDragging] = useState(false);
  const { upload, isUploading } = useAttachmentUploader();

  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    textarea.focus();
    const end = textarea.value.length;
    textarea.setSelectionRange(end, end);
  }, []);

  function insertAtCursor(text: string) {
    const textarea = textareaRef.current;
    if (!textarea) {
      onChange(value + text);
      return;
    }
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const next = value.slice(0, start) + text + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      textarea.focus();
      const position = start + text.length;
      textarea.setSelectionRange(position, position);
    });
  }

  function wrapSelection(prefix: string, suffix = prefix, placeholder = "text") {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = value.slice(start, end) || placeholder;
    const next = value.slice(0, start) + prefix + selected + suffix + value.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length + selected.length);
    });
  }

  function prefixLine(prefix: string) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const lineStart = value.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
    const next = value.slice(0, lineStart) + prefix + value.slice(lineStart);
    onChange(next);
    requestAnimationFrame(() => {
      textarea.focus();
      textarea.setSelectionRange(start + prefix.length, start + prefix.length);
    });
  }

  async function uploadImages(files: File[]) {
    const images = files.filter((file) => resolveAttachmentMimeType(file).startsWith("image/"));
    if (images.length === 0) {
      toast.error("Only images can be embedded in a description.");
      return;
    }

    let insertion = "";
    for (const file of images) {
      const validationError = validateAttachmentFile(file);
      if (validationError) {
        toast.error(`${file.name}: ${validationError}`);
        continue;
      }
      try {
        const descriptor = await upload(file, { boardId, taskId, purpose: "description" });
        try {
          await registerDescriptionImage(taskId, descriptor.storagePath);
        } catch (error) {
          await deleteAttachmentFile(descriptor.storagePath).catch(() => undefined);
          throw error;
        }
        insertion += `![${markdownImageAlt(descriptor.fileName)}](${attachmentMarkdownRef(descriptor.storagePath)})\n`;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : "The image upload failed.");
      }
    }
    if (insertion) insertAtCursor(insertion);
  }

  function handleImageInput(event: ChangeEvent<HTMLInputElement>) {
    const files = event.target.files;
    if (files) void uploadImages(Array.from(files));
    event.target.value = "";
  }

  function handlePaste(event: ClipboardEvent<HTMLTextAreaElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.some((file) => file.type.startsWith("image/"))) {
      event.preventDefault();
      void uploadImages(files);
    }
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (event.dataTransfer.files.length > 0) {
      void uploadImages(Array.from(event.dataTransfer.files));
    }
  }

  const toolbar: { label: string; icon: ReactNode; action: () => void }[] = [
    { label: "Bold", icon: <Bold className="size-3.5" />, action: () => wrapSelection("**") },
    { label: "Italic", icon: <Italic className="size-3.5" />, action: () => wrapSelection("*") },
    {
      label: "Heading",
      icon: <Heading2 className="size-3.5" />,
      action: () => prefixLine("## "),
    },
    {
      label: "Link",
      icon: <Link2 className="size-3.5" />,
      action: () => wrapSelection("[", "](https://)", "link text"),
    },
    { label: "Quote", icon: <Quote className="size-3.5" />, action: () => prefixLine("> ") },
    { label: "Bulleted list", icon: <List className="size-3.5" />, action: () => prefixLine("- ") },
    {
      label: "Numbered list",
      icon: <ListOrdered className="size-3.5" />,
      action: () => prefixLine("1. "),
    },
    {
      label: "Inline code",
      icon: <Code2 className="size-3.5" />,
      action: () => wrapSelection("`"),
    },
    {
      label: "Table",
      icon: <Table2 className="size-3.5" />,
      action: () => insertAtCursor("\n| Column | Column |\n| --- | --- |\n| Value | Value |\n"),
    },
  ];

  return (
    <div className="mt-2 overflow-hidden rounded-lg border border-border/80 bg-background">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-border/70 bg-muted/30 px-1.5 py-1">
        {!preview ? (
          <>
            {/* Toolbar actions only read refs in click handlers, not during render. */}
            {/* eslint-disable-next-line react-hooks/refs */}
            {toolbar.map((item) => (
              <Button
                key={item.label}
                type="button"
                variant="ghost"
                size="icon-xs"
                aria-label={item.label}
                title={item.label}
                onClick={item.action}
                disabled={isUploading}
              >
                {item.icon}
              </Button>
            ))}
            <span className="mx-1 h-4 w-px bg-border" aria-hidden="true" />
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="Insert image"
              title="Insert image"
              onClick={() => imageInputRef.current?.click()}
              disabled={isUploading}
            >
              {isUploading ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <ImagePlus className="size-3.5" />
              )}
            </Button>
          </>
        ) : null}
        <div className="ml-auto flex items-center gap-0.5 rounded-md bg-muted p-0.5">
          <button
            type="button"
            onClick={() => setPreview(false)}
            aria-pressed={!preview}
            className={cn(
              "rounded px-2 py-1 text-[11px] font-medium transition-colors",
              !preview ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
            )}
          >
            Write
          </button>
          <button
            type="button"
            onClick={() => setPreview(true)}
            aria-pressed={preview}
            className={cn(
              "rounded px-2 py-1 text-[11px] font-medium transition-colors",
              preview ? "bg-background text-foreground shadow-xs" : "text-muted-foreground",
            )}
          >
            Preview
          </button>
        </div>
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        multiple
        className="sr-only"
        tabIndex={-1}
        onChange={handleImageInput}
        aria-label="Insert images"
      />

      {preview ? (
        <div className="min-h-24 px-3 py-3">
          {value.trim() ? (
            <TaskMarkdown content={value} />
          ) : (
            <p className="text-[13px] text-muted-foreground">Nothing to preview.</p>
          )}
        </div>
      ) : (
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={handleDrop}
          className={cn("relative", dragging && "ring-2 ring-inset ring-ring/40")}
        >
          <Textarea
            ref={textareaRef}
            id="task-description-input"
            autoFocus
            value={value}
            maxLength={50000}
            onChange={(event) => onChange(event.target.value)}
            onPaste={handlePaste}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                onCancel();
              }
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                onSave();
              }
            }}
            placeholder="Write a detailed description. Markdown is supported. Paste or drop images to embed them."
            className="min-h-40 resize-y rounded-none border-0 bg-transparent px-3 py-3 text-[13px] leading-relaxed shadow-none focus-visible:ring-0"
            aria-label="Task description"
          />
          {dragging ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-background/80 text-[12px] font-medium text-muted-foreground">
              Drop images to embed
            </div>
          ) : null}
        </div>
      )}

      <div className="flex items-center justify-between gap-3 border-t border-border/70 px-2.5 py-1.5 text-[10px] text-muted-foreground">
        <span>Markdown supported · paste or drop images</span>
        <span className="tabular-nums">{value.length.toLocaleString()} / 50,000</span>
      </div>
    </div>
  );
}
