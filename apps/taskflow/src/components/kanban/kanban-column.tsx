import { useCallback, useState } from "react";
import { MoreHorizontal, Plus } from "lucide-react";
import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useVirtualizer } from "@tanstack/react-virtual";
import { StatusIcon } from "@/components/shared/status-icon";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/lib/utils";
import { getTaskStatusLabel } from "@/lib/task-utils";
import type { Task, TaskStatus } from "@/types/task";

export const KANBAN_VIRTUALIZATION_THRESHOLD = 40;
import { SortableTaskCard, TaskCard } from "./task-card";

interface KanbanColumnProps {
  status: TaskStatus;
  tasks: Task[];
  boardId: string;
  isOver: boolean;
  showGhost: boolean;
  onActions: (task: Task) => void;
  onActionsIntent?: () => void;
  /** Opens the create-task modal with this column preselected. */
  onNewTask: (status: TaskStatus) => void;
  onNewTaskIntent?: () => void;
  boardHref?: string;
  /** INTEGRATION: applies a board-wide ordering change. */
  onSort: (sort: "priority" | "due") => void;
  canQuickAdd?: boolean;
  canDragTask?: (task: Task) => boolean;
}

export function KanbanColumn({
  status,
  tasks,
  boardId,
  isOver,
  showGhost,
  onActions,
  onActionsIntent,
  onNewTask,
  onNewTaskIntent,
  boardHref,
  onSort,
  canQuickAdd = true,
  canDragTask = () => true,
}: KanbanColumnProps) {
  const label = getTaskStatusLabel(status);
  const { setNodeRef } = useDroppable({ id: status, data: { type: "column", status } });
  const virtualized = tasks.length > KANBAN_VIRTUALIZATION_THRESHOLD;
  const [scrollElement, setScrollElement] = useState<HTMLDivElement | null>(null);
  const scrollRef = useCallback((node: HTMLDivElement | null) => setScrollElement(node), []);
  const virtualizer = useVirtualizer({
    count: virtualized ? tasks.length : 0,
    getScrollElement: () => scrollElement,
    estimateSize: () => 128,
    gap: 8,
    overscan: 6,
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={`${label} column`}
      className={cn(
        "flex h-full w-[300px] shrink-0 flex-col rounded-xl bg-muted/50 transition-colors",
        isOver && "bg-muted/80 ring-1 ring-foreground/10",
      )}
    >
      <header className="flex items-center gap-1.5 px-3 py-2">
        <StatusIcon status={status} className="size-3.5 shrink-0" />
        <h2 className="truncate text-[13px] font-semibold text-foreground">{label}</h2>
        <span className="rounded-md bg-background/80 px-1.5 text-[11px] font-medium tabular-nums text-muted-foreground">
          {tasks.length}
        </span>
        <div className="ml-auto flex items-center gap-0.5">
          <DropdownMenu>
            <DropdownMenuTrigger
              className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-background/80 hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50"
              aria-label={`${label} column options`}
            >
              <MoreHorizontal className="size-3.5" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              {canQuickAdd ? (
                <>
                  <DropdownMenuItem
                    onClick={() => onNewTask(status)}
                    onPointerEnter={onNewTaskIntent}
                  >
                    <Plus className="size-3.5" /> Add task
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem onClick={() => onSort("priority")}>
                Sort by priority
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onSort("due")}>Sort by due date</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
          {canQuickAdd ? (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label={`Add task to ${label}`}
              onClick={() => onNewTask(status)}
              onPointerEnter={onNewTaskIntent}
              onFocus={onNewTaskIntent}
              className="text-muted-foreground hover:bg-background/80"
            >
              <Plus />
            </Button>
          ) : null}
        </div>
      </header>

      <div className="relative min-h-0 flex-1">
        {virtualized ? (
          <div ref={scrollRef} className="h-full overflow-y-auto overscroll-contain px-2.5">
            <div className="relative pb-4" style={{ height: virtualizer.getTotalSize() }}>
              {virtualizer.getVirtualItems().map((virtualItem) => {
                const task = tasks[virtualItem.index];
                if (!task) return null;
                return (
                  <div
                    key={task.id}
                    data-index={virtualItem.index}
                    ref={virtualizer.measureElement}
                    className="absolute top-0 right-2.5 left-2.5"
                    style={{ transform: `translateY(${virtualItem.start}px)` }}
                  >
                    <TaskCard
                      task={task}
                      boardId={boardId}
                      onActions={onActions}
                      onActionsIntent={onActionsIntent}
                      boardHref={boardHref}
                    />
                  </div>
                );
              })}
              {showGhost ? (
                <div
                  aria-hidden="true"
                  className="absolute right-2.5 left-2.5 h-16 rounded-lg border-2 border-dashed border-foreground/20 bg-background/50"
                  style={{ top: virtualizer.getTotalSize() + 8 }}
                />
              ) : null}
            </div>
          </div>
        ) : (
          <ScrollArea className="h-full">
            <div className="flex flex-col gap-2 px-2.5 pb-4">
              <SortableContext
                items={tasks.map((task) => task.id)}
                strategy={verticalListSortingStrategy}
              >
                {tasks.map((task) => (
                  <SortableTaskCard
                    key={task.id}
                    task={task}
                    boardId={boardId}
                    onActions={onActions}
                    onActionsIntent={onActionsIntent}
                    boardHref={boardHref}
                    canDrag={canDragTask(task)}
                  />
                ))}
              </SortableContext>

              {showGhost ? (
                <div
                  aria-hidden="true"
                  className="h-16 rounded-lg border-2 border-dashed border-foreground/20 bg-background/50"
                />
              ) : null}

              {tasks.length === 0 && !showGhost && canQuickAdd ? (
                <button
                  type="button"
                  onClick={() => onNewTask(status)}
                  onPointerEnter={onNewTaskIntent}
                  onFocus={onNewTaskIntent}
                  className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-[11px] font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
                >
                  <Plus className="size-4" aria-hidden="true" />
                  Add task
                </button>
              ) : null}
            </div>
          </ScrollArea>
        )}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-8 rounded-b-xl bg-gradient-to-t from-muted/80 to-transparent"
        />
      </div>
    </section>
  );
}
