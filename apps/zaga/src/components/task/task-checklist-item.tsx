"use client";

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

interface ChecklistItemRowProps {
  item: ChecklistItem;
  isFirst: boolean;
  isLast: boolean;
  onToggle: (itemId: string, completed: boolean) => void;
  onEdit: (itemId: string, label: string) => void;
  onDelete: (itemId: string) => void;
  onMove: (itemId: string, direction: -1 | 1) => void;
}

/**
 * One sortable checklist row. Desktop: 36px tall with a drag handle revealed on
 * hover. Mobile: 48px minimum with move up/down in the row menu. Checkbox and
 * label are wired together for one click target and an accessible name.
 */
export function SortableChecklistItem({
  item,
  isFirst,
  isLast,
  onToggle,
  onEdit,
  onDelete,
  onMove,
}: ChecklistItemRowProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(item.label);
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
  });

  const checkboxId = `checklist-${item.id}`;

  function startEditing() {
    setDraft(item.label);
    setEditing(true);
  }

  function saveLabel() {
    const next = draft.trim();
    if (next) onEdit(item.id, next);
    setEditing(false);
  }

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "group/item flex min-h-12 items-center gap-2.5 px-1 md:min-h-9",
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
          <Checkbox
            id={checkboxId}
            checked={item.completed}
            onCheckedChange={(checked) => onToggle(item.id, checked)}
            aria-label={item.label}
            className="shrink-0"
          />
          <label
            htmlFor={checkboxId}
            className={cn(
              "min-w-0 flex-1 cursor-pointer text-[13px] leading-snug transition-colors",
              item.completed
                ? "text-muted-foreground line-through decoration-muted-foreground/50"
                : "text-foreground",
            )}
          >
            {item.label}
          </label>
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
        </>
      )}
    </li>
  );
}
