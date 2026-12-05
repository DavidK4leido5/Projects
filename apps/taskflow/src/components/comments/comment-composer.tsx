import { Loader2, Reply, Send, X } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import type { Editor } from "@tiptap/core";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { selectDraftsForUser, useAppStore } from "@/stores/app-store";
import { useSessionStore } from "@/stores/session-store";
import { mentionIdsFromHtml, plainTextFromHtml } from "@/lib/collab-utils";
import type { CreateCommentInput, TaskComment, UpdateCommentInput } from "@/types/collab";
import type { Member } from "@/types/task";
import { ComposerAttachments, type ComposerAttachmentsHandle } from "./composer-attachments";
import { RichTextEditor } from "./rich-text-editor";

interface CommentComposerProps {
  taskId: string;
  boardId: string;
  members: Member[];
  editing?: TaskComment | null;
  isSubmitting: boolean;
  onCreate: (input: CreateCommentInput) => Promise<boolean>;
  onUpdate: (input: UpdateCommentInput) => Promise<boolean>;
  onCancelEdit: () => void;
  onTyping?: () => void;
}

function initialDraftContent(editing?: TaskComment | null, draft?: string): string {
  if (editing) return editing.bodyHtml;
  return draft ?? "";
}

export function CommentComposer({
  taskId,
  boardId,
  members,
  editing,
  isSubmitting,
  onCreate,
  onUpdate,
  onCancelEdit,
  onTyping,
}: CommentComposerProps) {
  const userId = useSessionStore((state) => state.userId);
  const drafts = useAppStore(selectDraftsForUser(userId));
  const draft = drafts[taskId] ?? "";
  const setDraft = useAppStore((state) => state.setDraft);
  const clearDraft = useAppStore((state) => state.clearDraft);
  const replyTo = useAppStore((state) => state.comments.replyTo);
  const clearReply = useAppStore((state) => state.clearReply);

  const initialContent = useMemo(
    () => initialDraftContent(editing, draft),
    // The editor is intentionally remounted when the edit target changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [editing?.id, taskId],
  );
  const [html, setHtml] = useState(initialContent);
  const [plainText, setPlainText] = useState(
    editing?.plainText ?? plainTextFromHtml(initialContent),
  );
  const [mode, setMode] = useState<"comment" | "post">("comment");
  const [title, setTitle] = useState("");
  const [attachments, setAttachments] = useState<CreateCommentInput["attachments"]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [resetKey, setResetKey] = useState(0);
  const attachmentsRef = useRef<ComposerAttachmentsHandle>(null);
  const editorRef = useRef<Editor | null>(null);

  const canSend =
    plainText.trim().length > 0 &&
    !isSubmitting &&
    !isUploading &&
    (mode !== "post" || title.trim().length > 0);

  function handleChange(nextHtml: string, nextText: string) {
    onTyping?.();
    setHtml(nextHtml);
    setPlainText(nextText);
    if (!editing) setDraft(userId ?? "", taskId, nextHtml);
  }

  function insertAtCursor(value: string) {
    editorRef.current?.chain().focus().insertContent(value).run();
  }

  async function submit() {
    if (!canSend) return;
    if (editing) {
      const ok = await onUpdate({ bodyHtml: html, plainText });
      if (ok) {
        clearDraft(userId ?? "", taskId);
        setResetKey((value) => value + 1);
        setAttachments([]);
      }
      return;
    }

    const input = {
      bodyHtml: html,
      plainText,
      parentId: replyTo?.commentId,
      mentionIds: mentionIdsFromHtml(html),
      attachments,
      ...(mode === "post"
        ? { kind: "post" as const, title: title.trim() }
        : { kind: "comment" as const }),
    } as CreateCommentInput;

    const ok = await onCreate(input);
    if (ok) {
      clearDraft(userId ?? "", taskId);
      clearReply();
      setAttachments([]);
      setTitle("");
      setMode("comment");
      setResetKey((value) => value + 1);
    }
  }

  function cancelContext() {
    if (editing) onCancelEdit();
    else if (replyTo) clearReply();
  }

  return (
    <div
      className="shrink-0 border-t border-border/70 bg-background px-3 pt-2 pb-[max(0.75rem,env(safe-area-inset-bottom))]"
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        const files = Array.from(event.dataTransfer.files);
        if (files.length === 0) return;
        event.preventDefault();
        attachmentsRef.current?.addFiles(files);
      }}
    >
      {editing || replyTo ? (
        <div className="mb-1.5 flex items-center gap-1.5 rounded-md bg-muted/60 px-2 py-1 text-[11px] text-muted-foreground">
          {editing ? null : <Reply className="size-3" aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate">
            {editing ? "Editing comment" : "Replying to " + replyTo?.name}
          </span>
          <button
            type="button"
            onClick={cancelContext}
            aria-label="Cancel"
            className="flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <X className="size-3" aria-hidden="true" />
          </button>
        </div>
      ) : null}

      {!editing && !replyTo ? (
        <div role="tablist" aria-label="Composer mode" className="mb-1 flex items-center gap-1">
          {(["comment", "post"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={mode === tab}
              onClick={() => setMode(tab)}
              className={cn(
                "rounded-md px-2 py-0.5 text-[11px] font-medium transition-colors",
                mode === tab
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {tab === "comment" ? "Comment" : "Post"}
            </button>
          ))}
        </div>
      ) : null}

      {mode === "post" && !editing && !replyTo ? (
        <Input
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          placeholder="Post title"
          aria-label="Post title"
          className="mb-1.5 h-7 border-border/70 bg-background text-[12px]"
        />
      ) : null}

      <RichTextEditor
        key={editing?.id ?? "new-" + resetKey}
        initialContent={initialContent}
        members={members}
        placeholder={
          editing
            ? "Edit your comment…"
            : replyTo
              ? "Reply to " + replyTo.name + "…"
              : "Write a comment…"
        }
        autoFocus={!editing}
        onChange={handleChange}
        onSubmit={() => void submit()}
        onEscape={cancelContext}
        onPasteFiles={(files) => attachmentsRef.current?.addFiles(files)}
        onReady={(editor) => {
          editorRef.current = editor;
        }}
        className="bg-background"
      />

      <div className="mt-1.5 flex flex-wrap items-center gap-1">
        <ComposerAttachments
          ref={attachmentsRef}
          key={"attachments-" + resetKey}
          taskId={taskId}
          boardId={boardId}
          disabled={isSubmitting}
          onChange={setAttachments}
          onUploadingChange={setIsUploading}
          onEmoji={(emoji) => insertAtCursor(emoji)}
          onMention={() => insertAtCursor("@")}
        />
        <div className="ml-auto flex items-center gap-2">
          <span className="hidden text-[10px] text-muted-foreground sm:inline">
            Enter to send · Shift+Enter for a new line
          </span>
          <Button
            type="button"
            size="sm"
            disabled={!canSend}
            onClick={() => void submit()}
            aria-label={editing ? "Save comment" : "Send comment"}
            className="h-7 gap-1 px-2.5"
          >
            {isSubmitting ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Send className="size-3.5" aria-hidden="true" />
            )}
            {editing ? "Save" : "Send"}
          </Button>
        </div>
      </div>
    </div>
  );
}
