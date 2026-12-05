import { Pencil } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

interface TaskDescriptionProps {
  description?: string;
  onSave: (value: string) => void;
  /** False renders the description read-only, with no edit affordance. */
  canEdit?: boolean;
}

/**
 * Read/edit description with an auto-growing textarea (the shadcn textarea uses
 * field-sizing-content, so it grows with the text instead of scrolling).
 */
export function TaskDescription({ description, onSave, canEdit = true }: TaskDescriptionProps) {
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
        <div className="mt-2">
          <label htmlFor="task-description-input" className="sr-only">
            Task description
          </label>
          <Textarea
            id="task-description-input"
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
              }
              if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) {
                event.preventDefault();
                save();
              }
            }}
            placeholder="Add context for the next person…"
            className="min-h-24 text-[13px] leading-relaxed"
          />
          <div className="mt-2 flex items-center justify-end gap-1.5">
            <Button variant="ghost" size="sm" onClick={() => setEditing(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={save}>
              Save
            </Button>
          </div>
        </div>
      ) : description ? (
        <p className="mt-1.5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90">
          {description}
        </p>
      ) : canEdit ? (
        <button
          type="button"
          onClick={startEditing}
          className="mt-1.5 rounded-md text-left text-[13px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          Add a description to give the next person context.
        </button>
      ) : (
        <p className="mt-1.5 text-[13px] text-muted-foreground">No description.</p>
      )}
    </section>
  );
}
