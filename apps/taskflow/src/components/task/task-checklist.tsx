import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { Ellipsis, ListChecks, Plus } from "lucide-react";
import { useRef, useState, type ClipboardEvent, type FormEvent, type KeyboardEvent } from "react";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/shared/empty-state";
import { cn } from "@/lib/utils";
import type { ChecklistItem } from "@/types/task";
import { SortableChecklistItem } from "./task-checklist-item";

interface TaskChecklistProps {
  items: ChecklistItem[];
  isDeveloper: boolean;
  canEditDeveloperFields: boolean;
  developerFieldsDisabledReason?: string;
  onToggle: (itemId: string, completed: boolean) => void;
  onAdd: (labels: string[]) => void;
  onEdit: (itemId: string, label: string) => void;
  onDelete: (itemId: string) => void;
  onReorder: (activeId: string, overId: string) => void;
  onMove: (itemId: string, direction: -1 | 1) => void;
  onCommitChange: (itemId: string, commitSha: string) => void;
  /** False renders a read-only checklist (no add, toggle, edit, delete, or drag). */
  canEdit?: boolean;
}

/**
 * Checklist block: count header, thin completion bar, sortable rows and the
 * inline add input. "Hide completed" is a local view filter only; the counts and
 * progress still reflect every step so the hero ring never disagrees.
 */
export function TaskChecklist({
  items,
  isDeveloper,
  canEditDeveloperFields,
  developerFieldsDisabledReason,
  onToggle,
  onAdd,
  onEdit,
  onDelete,
  onReorder,
  onMove,
  onCommitChange,
  canEdit = true,
}: TaskChecklistProps) {
  const [hideCompleted, setHideCompleted] = useState(false);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  const completed = items.filter((item) => item.completed).length;
  const total = items.length;
  const progress = total === 0 ? 0 : Math.round((completed / total) * 100);
  const visibleItems = hideCompleted ? items.filter((item) => !item.completed) : items;
  const visibleIds = visibleItems.map((item) => item.id);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  function handleDragEnd(event: DragEndEvent) {
    if (!canEdit) return;
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    onReorder(String(active.id), String(over.id));
  }

  function submitDraft() {
    if (!canEdit) return;
    const labels = draft
      .split(/\r?\n/)
      .map((label) => label.trim())
      .filter(Boolean);
    if (labels.length === 0) return;
    onAdd(labels);
    setDraft("");
    inputRef.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitDraft();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setDraft("");
      inputRef.current?.blur();
    }
  }

  function handlePaste(event: ClipboardEvent<HTMLInputElement>) {
    const text = event.clipboardData.getData("text");
    const lines = text
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length < 2) return;
    event.preventDefault();
    onAdd(lines);
    setDraft("");
    inputRef.current?.focus();
  }

  return (
    <section aria-labelledby="checklist-heading" className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <h2 id="checklist-heading" className="text-[13px] font-semibold tracking-tight">
            Checklist
          </h2>
          <span className="text-[11px] tabular-nums text-muted-foreground">
            {completed}/{total}
          </span>
        </div>
        <DropdownMenu open={optionsOpen} onOpenChange={setOptionsOpen}>
          <DropdownMenuTrigger
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-xs" }),
              "size-8 text-muted-foreground md:size-6",
            )}
            aria-label="Checklist options"
          >
            <Ellipsis className="size-3.5" aria-hidden="true" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuCheckboxItem
              checked={hideCompleted}
              onCheckedChange={(checked) => {
                setHideCompleted(checked);
                setOptionsOpen(false);
              }}
            >
              Hide completed
            </DropdownMenuCheckboxItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <div
          className="h-full rounded-full bg-primary motion-safe:transition-[width] motion-safe:duration-300 motion-safe:ease-out"
          style={{ width: `${progress}%` }}
        />
      </div>

      {isDeveloper && !canEditDeveloperFields && developerFieldsDisabledReason ? (
        <p className="mt-2 text-[11px] text-muted-foreground">{developerFieldsDisabledReason}</p>
      ) : null}

      <p className="sr-only" aria-live="polite">
        {completed} of {total} checklist steps complete
      </p>

      {total === 0 ? (
        <EmptyState
          icon={ListChecks}
          title={canEdit ? "Add your first step" : "No checklist steps"}
          description={
            canEdit
              ? "Small steps keep the task moving. Add one below and check it off as you go."
              : "This task does not have a checklist yet."
          }
          className="mt-3 border-border/70 py-8"
        />
      ) : visibleItems.length === 0 ? (
        <p className="mt-3 rounded-lg border border-dashed border-border/70 px-3 py-4 text-center text-[11px] text-muted-foreground">
          All steps are complete and hidden. Toggle “Hide completed” off to see them.
        </p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={visibleIds} strategy={verticalListSortingStrategy}>
            <ul className="mt-1 divide-y divide-border/50">
              {visibleItems.map((item, index) => (
                <SortableChecklistItem
                  key={item.id}
                  item={item}
                  isFirst={index === 0}
                  isLast={index === visibleItems.length - 1}
                  isDeveloper={isDeveloper}
                  canEditDeveloperFields={canEditDeveloperFields}
                  developerFieldsDisabledReason={developerFieldsDisabledReason}
                  onToggle={onToggle}
                  onEdit={onEdit}
                  onDelete={onDelete}
                  onMove={onMove}
                  onCommitChange={onCommitChange}
                  canEdit={canEdit}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      {canEdit ? (
        <form
          onSubmit={handleSubmit}
          className="mt-2 flex items-center gap-2 border-t border-border/50 pt-1.5"
        >
          <Plus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
          <label htmlFor="checklist-add-input" className="sr-only">
            Add a checklist step
          </label>
          <Input
            id="checklist-add-input"
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleKeyDown}
            onPaste={handlePaste}
            placeholder="Add a step…"
            aria-describedby="checklist-add-hint"
            className="h-7 border-0 bg-transparent px-0 text-[13px] shadow-none focus-visible:ring-0"
          />
        </form>
      ) : null}
      {canEdit ? (
        <p id="checklist-add-hint" className="sr-only">
          Press Enter to add a step. Paste multiple lines to add several at once. Press Escape to
          cancel.
        </p>
      ) : null}
    </section>
  );
}
