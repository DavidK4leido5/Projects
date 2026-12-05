import { ArrowDown, ArrowUp, Check, Ellipsis, GripVertical, Pencil, Trash2, X } from "lucide-react";
import { useState } from "react";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { buttonVariants } from "@/components/ui/button";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { ChecklistItem } from "@/types/task";

const COMMIT_SHA_PATTERN = /^[0-9a-f]{7,40}$/i;
const MISSING_COMMIT_HINT = "Add a commit SHA to complete this step.";

function commitShaError(value: string): string | null {
  if (!value) return null;
  return COMMIT_SHA_PATTERN.test(value) ? null : "Commit SHA must be 7 to 40 hex characters.";
}

interface ChecklistItemRowProps {
  item: ChecklistItem;
  isFirst: boolean;
  isLast: boolean;
  isDeveloper: boolean;
  canEditDeveloperFields: boolean;
  developerFieldsDisabledReason?: string;
  onToggle: (itemId: string, completed: boolean) => void;
  onEdit: (itemId: string, label: string) => void;
  onDelete: (itemId: string) => void;
  onMove: (itemId: string, direction: -1 | 1) => void;
  onCommitChange: (itemId: string, commitSha: string) => void;
  /** False renders the row read-only: no toggle, edit, delete, move, or drag. */
  canEdit?: boolean;
}

/**
 * One sortable checklist row. Desktop: 36px tall with a drag handle revealed on
 * hover. Mobile: 48px minimum with move up/down in the row menu. Checkbox and
 * label are wired together for one click target and an accessible name.
 *
 * Developer tasks add a second line with the item's commit SHA. The commit is
 * the completion proof: the checkbox stays disabled until one is saved, and the
 * input saves on Enter or blur.
 */
export function SortableChecklistItem({
  item,
  isFirst,
  isLast,
  isDeveloper,
  canEditDeveloperFields,
  developerFieldsDisabledReason,
  onToggle,
  onEdit,
  onDelete,
  onMove,
  onCommitChange,
  canEdit = true,
}: ChecklistItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.label);
  const [commitError, setCommitError] = useState<string | null>(null);
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: item.id,
    disabled: !canEdit,
  });

  const checkboxId = `checklist-${item.id}`;
  const commitInputId = `commit-${item.id}`;
  const commitErrorId = `commit-error-${item.id}`;
  const savedCommitSha = item.commitSha ?? "";
  const developerCheckboxDisabled =
    isDeveloper && (!savedCommitSha || !canEditDeveloperFields || !canEdit);
  const checkboxDisabled = !canEdit || developerCheckboxDisabled;
  const checkboxTitle = !canEdit
    ? "You do not have permission to edit this checklist."
    : !canEditDeveloperFields
      ? developerFieldsDisabledReason
      : developerCheckboxDisabled
        ? MISSING_COMMIT_HINT
        : undefined;
  const labelState = item.completed
    ? "text-muted-foreground line-through decoration-muted-foreground/50"
    : "text-foreground";

  function startEditing() {
    setDraft(item.label);
    setEditing(true);
  }

  function saveLabel() {
    if (!canEdit) return;
    const next = draft.trim();
    if (next) onEdit(item.id, next);
    setEditing(false);
  }

  function saveCommit(input: HTMLInputElement) {
    if (!canEdit || !canEditDeveloperFields) return;
    const next = input.value.trim();
    if (next === savedCommitSha) {
      input.value = savedCommitSha;
      setCommitError(null);
      return;
    }
    const error = commitShaError(next);
    if (error) {
      setCommitError(error);
      return;
    }
    input.value = next;
    setCommitError(null);
    onCommitChange(item.id, next);
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group/item flex min-h-12 gap-2.5 px-1 md:min-h-9",
        isDeveloper ? "items-start py-2 md:py-1.5" : "items-center",
        isDragging && "relative z-10 opacity-60",
      )}
    >
      {editing ? (
        <form
          className="flex w-full items-center gap-1.5"
          onSubmit={(event) => {
            event.preventDefault();
            saveLabel();
          }}
        >
          <label htmlFor={`edit-${item.id}`} className="sr-only">
            Edit step
          </label>
          <Input
            id={`edit-${item.id}`}
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                setEditing(false);
              }
            }}
            className="h-8 text-[13px]"
          />
          <Button type="submit" variant="ghost" size="icon-xs" aria-label="Save step">
            <Check className="size-3.5" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label="Cancel editing step"
            onClick={() => setEditing(false)}
          >
            <X className="size-3.5" aria-hidden="true" />
          </Button>
        </form>
      ) : (
        <>
          {isDeveloper ? (
            <>
              <span className="mt-0.5 flex shrink-0" title={checkboxTitle}>
                <Checkbox
                  id={checkboxId}
                  checked={item.completed}
                  disabled={checkboxDisabled}
                  onCheckedChange={(checked) => onToggle(item.id, checked)}
                  aria-label={item.label}
                />
              </span>
              <div className="min-w-0 flex-1">
                <label
                  htmlFor={checkboxId}
                  className={cn(
                    "block text-[13px] leading-snug transition-colors",
                    checkboxDisabled ? "cursor-default" : "cursor-pointer",
                    labelState,
                  )}
                >
                  {item.label}
                </label>
                <label htmlFor={commitInputId} className="sr-only">
                  Commit SHA for {item.label}
                </label>
                <Input
                  key={savedCommitSha || "empty"}
                  id={commitInputId}
                  defaultValue={savedCommitSha}
                  placeholder="Commit SHA"
                  maxLength={40}
                  disabled={!canEdit || !canEditDeveloperFields}
                  title={canEditDeveloperFields ? undefined : developerFieldsDisabledReason}
                  spellCheck={false}
                  autoComplete="off"
                  autoCapitalize="off"
                  aria-invalid={commitError ? true : undefined}
                  aria-describedby={commitError ? commitErrorId : undefined}
                  onChange={() => setCommitError(null)}
                  onBlur={(event) => saveCommit(event.currentTarget)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      event.currentTarget.blur();
                    }
                  }}
                  className="mt-1 h-7 max-w-[240px] font-mono text-[12px] tracking-tight"
                />
                {commitError ? (
                  <p id={commitErrorId} className="mt-1 text-[11px] text-destructive">
                    {commitError}
                  </p>
                ) : null}
              </div>
            </>
          ) : (
            <>
              <Checkbox
                id={checkboxId}
                checked={item.completed}
                disabled={!canEdit}
                onCheckedChange={(checked) => onToggle(item.id, checked)}
                aria-label={item.label}
                className="shrink-0"
              />
              <label
                htmlFor={checkboxId}
                className={cn(
                  "min-w-0 flex-1 text-[13px] leading-snug transition-colors",
                  canEdit ? "cursor-pointer" : "cursor-default",
                  labelState,
                )}
              >
                {item.label}
              </label>
            </>
          )}
          {canEdit ? (
            <div className="flex shrink-0 items-center gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-hover/item:opacity-100 md:group-focus-within/item:opacity-100">
              <DropdownMenu>
                <DropdownMenuTrigger
                  className={cn(
                    buttonVariants({ variant: "ghost", size: "icon-xs" }),
                    "size-8 text-muted-foreground md:size-6",
                  )}
                  aria-label={`Actions for ${item.label}`}
                >
                  <Ellipsis className="size-3.5" aria-hidden="true" />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="min-w-36">
                  <DropdownMenuItem onClick={startEditing}>
                    <Pencil aria-hidden="true" />
                    Edit
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={isFirst} onClick={() => onMove(item.id, -1)}>
                    <ArrowUp aria-hidden="true" />
                    Move up
                  </DropdownMenuItem>
                  <DropdownMenuItem disabled={isLast} onClick={() => onMove(item.id, 1)}>
                    <ArrowDown aria-hidden="true" />
                    Move down
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => onDelete(item.id)}>
                    <Trash2 aria-hidden="true" />
                    Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
              <button
                ref={setActivatorNodeRef}
                type="button"
                className="hidden size-7 cursor-grab touch-none items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing md:flex"
                aria-label={`Reorder ${item.label}`}
                {...attributes}
                {...(listeners ?? {})}
              >
                <GripVertical className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : null}
        </>
      )}
    </li>
  );
}
