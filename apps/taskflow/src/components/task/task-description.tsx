import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { TaskMarkdown } from "./task-markdown";
import { TaskMarkdownEditor } from "./task-markdown-editor";

interface TaskDescriptionProps {
  description?: string;
  taskId: string;
  boardId: string;
  onSave: (value: string) => void;
  /** False renders the description read-only, with no edit affordance. */
  canEdit?: boolean;
}

/**
 * Read/edit description as Markdown. Images are uploaded to the task's private
 * attachment storage and embedded as stable taskflow-image refs, so the saved
 * Markdown doesn't contain an expiring signed URL.
 */
export function TaskDescription({
  description,
  taskId,
  boardId,
  onSave,
  canEdit = true,
}: TaskDescriptionProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(description ?? "");

  function startEditing() {
    setDraft(description ?? "");
    setEditing(true);
  }

  function save() {
    if (!canEdit) return;
    onSave(draft.trim());
    setEditing(false);
  }

  function cancel() {
    setDraft(description ?? "");
    setEditing(false);
  }

  return (
    <section aria-labelledby="description-heading" className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2 id="description-heading" className="text-[13px] font-semibold tracking-tight">
          Description
        </h2>
        {!editing && canEdit ? (
          <Button
            variant="ghost"
            size="icon-xs"
            aria-label="Edit description"
            onClick={startEditing}
            className="text-muted-foreground"
          >
            <Pencil className="size-3.5" aria-hidden="true" />
          </Button>
        ) : null}
      </div>

      {editing ? (
        <div>
          <TaskMarkdownEditor
            value={draft}
            onChange={setDraft}
            boardId={boardId}
            taskId={taskId}
            onSave={save}
            onCancel={cancel}
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={cancel}>
              Cancel
            </Button>
            <Button size="sm" onClick={save}>
              Save
            </Button>
          </div>
        </div>
      ) : description ? (
        <TaskMarkdown content={description} className="mt-1.5" />
      ) : canEdit ? (
        <button
          type="button"
          onClick={startEditing}
          className="mt-1.5 rounded-md text-left text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Add a Markdown description with images and details.
        </button>
      ) : (
        <p className="mt-1.5 text-[13px] text-muted-foreground">No description.</p>
      )}
    </section>
  );
}
