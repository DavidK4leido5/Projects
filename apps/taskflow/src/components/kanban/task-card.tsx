import { Link } from "@/components/shared/app-link";
import {
  CalendarDays,
  CheckCircle2,
  CheckSquare,
  Code2,
  MessageSquare,
  MoreHorizontal,
  Paperclip,
  UserRound,
} from "lucide-react";
import { CSS } from "@dnd-kit/utilities";
import { useSortable } from "@dnd-kit/sortable";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { dueTone, formatDueDate, getChecklistCount, getTaskProgress } from "@/lib/task-utils";
import { useCanViewComments } from "@/hooks/use-task-permissions";
import { isTempId } from "@/lib/optimistic";
import { useAppStore } from "@/stores/app-store";
import type { Task } from "@/types/task";

interface TaskCardProps {
  task: Task;
  boardId: string;
  /** Opens the task actions drawer. */
  onActions: (task: Task) => void;
  /** Prefetches the task-actions drawer chunk on hover/focus. */
  onActionsIntent?: () => void;
  /** Board URL (with filters) carried into the task route so Back restores it. */
  boardHref?: string;
  dragging?: boolean;
  overlay?: boolean;
  className?: string;
}

export function TaskCard({
  task,
  boardId,
  onActions,
  onActionsIntent,
  boardHref,
  dragging,
  overlay,
  className,
}: TaskCardProps) {
  const { completed, total } = getChecklistCount(task);
  const progress = getTaskProgress(task.checklist);
  const tone = dueTone(task);
  const isDone = task.status === "done";
  const openComments = useAppStore((state) => state.openComments);
  // Personal boards have no comment surfaces at all; the task page and the
  // drawer read the same policy so there is one source of truth.
  const canViewComments = useCanViewComments(boardId);
  const creating = isTempId(task.id);
  const href = `/boards/${boardId}/tasks/${task.id}`;
  const linkState = boardHref ? { boardHref } : undefined;
  const labels = Array.from(new Map(task.labels.map((label) => [label.id, label])).values());

  return (
    <div
      className={cn(
        "group/card relative flex flex-col rounded-lg border border-border/70 bg-card p-3 text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-shadow hover:shadow-sm",
        isDone && "bg-muted/40",
        overlay &&
          "rotate-[2.5deg] cursor-grabbing shadow-2xl ring-1 ring-border motion-reduce:rotate-0",
        dragging && "opacity-40",
        className,
      )}
    >
      {task.priority === "urgent" ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-0 h-0.5 rounded-t-lg bg-red-500"
        />
      ) : null}

      <div className="flex items-start gap-1">
        <Link
          href={href}
          state={linkState}
          aria-disabled={creating || undefined}
          tabIndex={creating ? -1 : undefined}
          className="min-w-0 flex-1 rounded-sm outline-none after:absolute after:inset-0 after:rounded-lg focus-visible:after:ring-2 focus-visible:after:ring-ring/60"
          aria-label={creating ? `Saving task: ${task.title}` : `Open task: ${task.title}`}
          onClick={creating ? (event) => event.preventDefault() : undefined}
        >
          <p
            className={cn(
              "line-clamp-2 text-[13px] font-medium leading-snug",
              isDone && "text-muted-foreground",
            )}
          >
            {task.title}
          </p>
          {task.subtitle ? (
            <p className="mt-0.5 line-clamp-2 text-[11px] leading-relaxed text-muted-foreground">
              {task.subtitle}
            </p>
          ) : null}
        </Link>
        {isDone ? (
          <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-emerald-500" aria-label="Done" />
        ) : null}
        {creating ? null : (
          <Button
            type="button"
            variant="ghost"
            size="icon-xs"
            aria-label={`Actions for ${task.title}`}
            onClick={() => onActions(task)}
            onPointerEnter={onActionsIntent}
            onFocus={onActionsIntent}
            className="relative z-10 -mr-1.5 -mt-1 shrink-0 text-muted-foreground opacity-0 transition-opacity group-focus-within/card:opacity-100 group-hover/card:opacity-100 max-lg:opacity-100"
          >
            <MoreHorizontal />
          </Button>
        )}
      </div>

      {total > 0 ? (
        <div className="mt-2 flex items-center gap-1.5">
          <CheckSquare className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
          <div
            className="h-1 flex-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-label="Checklist progress"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress}
          >
            <div
              className={cn("h-full rounded-full", isDone ? "bg-emerald-500" : "bg-foreground/50")}
              style={{ width: `${progress}%` }}
            />
          </div>
          <span className="shrink-0 text-[10px] tabular-nums text-muted-foreground">
            {completed}/{total}
          </span>
        </div>
      ) : null}

      <div className="mt-2 flex flex-wrap items-center gap-1">
        {labels.slice(0, 2).map((label) => (
          <span
            key={label.id}
            className="inline-flex h-5 items-center gap-1 rounded-md bg-muted px-1.5 text-[10px] font-medium text-muted-foreground"
          >
            <span
              aria-hidden="true"
              className="size-1.5 rounded-full"
              style={{ backgroundColor: label.color }}
            />
            {label.name}
          </span>
        ))}
        <PriorityBadge priority={task.priority} compact className="h-5 px-1.5" />
        {task.taskType === "developer" ? (
          <span
            className="inline-flex h-5 items-center gap-0.5 rounded-md border border-border/70 px-1.5 text-[10px] font-medium text-muted-foreground"
            title="Developer task"
          >
            <Code2 className="size-3" aria-hidden="true" />
            Dev
          </span>
        ) : null}
        {task.dueDate ? (
          <span
            className={cn(
              "inline-flex h-5 items-center gap-1 rounded-md px-1.5 text-[11px] font-medium",
              tone === "normal"
                ? "bg-muted text-muted-foreground"
                : "bg-red-50 text-red-600 dark:bg-red-400/10 dark:text-red-400",
            )}
            title={tone === "overdue" ? "Overdue" : tone === "today" ? "Due today" : "Due date"}
          >
            <CalendarDays className="size-3" aria-hidden="true" />
            {formatDueDate(task.dueDate)}
          </span>
        ) : null}
        {task.attachmentsCount > 0 ? (
          <span
            className="inline-flex h-5 items-center gap-0.5 rounded-md bg-muted px-1.5 text-[10px] font-medium text-muted-foreground"
            title={`${task.attachmentsCount} attachments`}
          >
            <Paperclip className="size-3" aria-hidden="true" />
            {task.attachmentsCount}
          </span>
        ) : null}
        {canViewComments && !creating ? (
          <button
            type="button"
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              openComments(task.id);
            }}
            className="relative z-10 inline-flex h-5 items-center gap-0.5 rounded-md bg-muted px-1.5 text-[10px] font-medium text-muted-foreground transition-colors hover:bg-muted-foreground/15 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
            title={task.commentsCount > 0 ? `${task.commentsCount} comments` : "Open comments"}
            aria-label={`Open comments for ${task.title}`}
          >
            <MessageSquare className="size-3" aria-hidden="true" />
            {task.commentsCount > 0 ? task.commentsCount : null}
          </button>
        ) : null}
        <span className="ml-auto flex shrink-0 items-center">
          {task.assignees.length > 0 ? (
            <AvatarGroup members={task.assignees} max={3} />
          ) : (
            <span
              className="flex size-6 items-center justify-center rounded-full border border-dashed border-muted-foreground/40 text-muted-foreground"
              title="Unassigned"
            >
              <UserRound className="size-3" aria-hidden="true" />
              <span className="sr-only">Unassigned</span>
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

interface SortableTaskCardProps {
  task: Task;
  boardId: string;
  onActions: (task: Task) => void;
  onActionsIntent?: () => void;
  boardHref?: string;
  canDrag?: boolean;
}

export function SortableTaskCard({
  task,
  boardId,
  onActions,
  onActionsIntent,
  boardHref,
  canDrag = true,
}: SortableTaskCardProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({
    id: task.id,
    data: { type: "task", status: task.status },
    disabled: !canDrag || isTempId(task.id),
  });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn("relative rounded-lg", isDragging && "z-20")}
    >
      <div
        ref={setActivatorNodeRef}
        {...attributes}
        {...(canDrag ? listeners : {})}
        className={cn(
          "touch-manipulation rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
          canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-default",
        )}
      >
        <TaskCard
          task={task}
          boardId={boardId}
          onActions={onActions}
          onActionsIntent={onActionsIntent}
          boardHref={boardHref}
          dragging={isDragging}
        />
      </div>
    </div>
  );
}
