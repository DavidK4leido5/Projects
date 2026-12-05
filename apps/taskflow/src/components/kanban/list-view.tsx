import { Link } from "@/components/shared/app-link";
import { ChevronRight, MoreHorizontal } from "lucide-react";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { StatusIcon } from "@/components/shared/status-icon";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { cn } from "@/lib/utils";
import {
  dueTone,
  formatDueDate,
  getChecklistCount,
  getPriorityLabel,
  getTaskStatusLabel,
} from "@/lib/task-utils";
import type { Task } from "@/types/task";
import { groupTasks } from "./filters";
import type { GroupKey } from "./types";

interface ListViewProps {
  tasks: Task[];
  boardId: string;
  group: GroupKey;
  onActions: (task: Task) => void;
  onActionsIntent?: () => void;
  /** Board URL with filters, carried into task links so Back restores them. */
  boardHref?: string;
  className?: string;
}

function GroupIcon({ group, keyName }: { group: GroupKey; keyName: string }) {
  if (group === "priority") {
    const color =
      keyName === "urgent"
        ? "border-red-500"
        : keyName === "high"
          ? "border-orange-500"
          : keyName === "medium"
            ? "border-blue-500"
            : "border-slate-400";
    return <span className={cn("size-2.5 rounded-full border-2", color)} aria-hidden="true" />;
  }
  return <StatusIcon status={keyName as Task["status"]} className="size-3.5" />;
}

function groupLabel(group: GroupKey, keyName: string): string {
  return group === "priority"
    ? getPriorityLabel(keyName as Task["priority"])
    : getTaskStatusLabel(keyName as Task["status"]);
}

function TaskRow({
  task,
  boardId,
  onActions,
  onActionsIntent,
  boardHref,
}: {
  task: Task;
  boardId: string;
  onActions: (task: Task) => void;
  onActionsIntent?: () => void;
  boardHref?: string;
}) {
  const { completed, total } = getChecklistCount(task);
  const tone = dueTone(task);
  const isDone = task.status === "done";

  return (
    <div className="group/row relative flex h-9 items-center gap-2 border-b border-border/50 pr-1 pl-2 transition-colors last:border-b-0 hover:bg-muted/40">
      <Link
        href={`/boards/${boardId}/tasks/${task.id}`}
        state={boardHref ? { boardHref } : undefined}
        className="flex min-w-0 flex-1 items-center gap-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
        aria-label={`Open task: ${task.title}`}
      >
        <StatusIcon status={task.status} className="size-3.5 shrink-0" />
        <span className={cn("truncate text-[13px] font-medium", isDone && "text-muted-foreground")}>
          {task.title}
        </span>
        {task.subtitle ? (
          <span className="hidden min-w-0 truncate text-[11px] text-muted-foreground md:inline">
            {task.subtitle}
          </span>
        ) : null}
      </Link>

      {total > 0 ? (
        <span className="hidden shrink-0 items-center gap-1.5 sm:flex" title="Checklist progress">
          <span className="h-1 w-10 overflow-hidden rounded-full bg-muted">
            <span
              className={cn(
                "block h-full rounded-full",
                isDone ? "bg-emerald-500" : "bg-foreground/50",
              )}
              style={{ width: `${Math.round((completed / total) * 100)}%` }}
            />
          </span>
          <span className="text-[10px] tabular-nums text-muted-foreground">
            {completed}/{total}
          </span>
        </span>
      ) : null}

      <span className="shrink-0">
        <PriorityBadge priority={task.priority} compact className="h-5 px-1.5" />
      </span>

      {task.dueDate ? (
        <span
          className={cn(
            "inline w-11 shrink-0 text-right text-[11px] font-medium tabular-nums sm:w-14",
            tone === "normal" ? "text-muted-foreground" : "text-red-600 dark:text-red-400",
          )}
          title={tone === "overdue" ? "Overdue" : tone === "today" ? "Due today" : "Due date"}
        >
          {formatDueDate(task.dueDate)}
        </span>
      ) : (
        <span className="hidden w-14 shrink-0 sm:inline" />
      )}

      <span className="hidden shrink-0 sm:inline-flex">
        {task.assignees.length > 0 ? <AvatarGroup members={task.assignees} max={2} /> : null}
      </span>

      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        aria-label={`Actions for ${task.title}`}
        onClick={() => onActions(task)}
        onPointerEnter={onActionsIntent}
        onFocus={onActionsIntent}
        className="shrink-0 text-muted-foreground opacity-0 transition-opacity group-focus-within/row:opacity-100 group-hover/row:opacity-100 max-sm:opacity-100"
      >
        <MoreHorizontal />
      </Button>
    </div>
  );
}

export function ListView({
  tasks,
  boardId,
  group,
  onActions,
  onActionsIntent,
  boardHref,
  className,
}: ListViewProps) {
  const groups = groupTasks(tasks, group);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      {groups.map((item) => (
        <Collapsible key={item.key} defaultOpen className="flex flex-col">
          <CollapsibleTrigger className="group/header flex h-8 w-full items-center gap-2 rounded-md px-2 text-left transition-colors outline-none hover:bg-muted/60 focus-visible:ring-2 focus-visible:ring-ring/60">
            <ChevronRight
              className="size-3.5 shrink-0 text-muted-foreground transition-transform group-data-[panel-open]/header:rotate-90"
              aria-hidden="true"
            />
            <GroupIcon group={group} keyName={item.key} />
            <span className="text-[12px] font-semibold">{groupLabel(group, item.key)}</span>
            <span className="rounded-md bg-muted px-1.5 text-[10px] font-medium tabular-nums text-muted-foreground">
              {item.tasks.length}
            </span>
          </CollapsibleTrigger>
          <CollapsibleContent>
            {item.tasks.length > 0 ? (
              item.tasks.map((task) => (
                <TaskRow
                  key={task.id}
                  task={task}
                  boardId={boardId}
                  onActions={onActions}
                  onActionsIntent={onActionsIntent}
                  boardHref={boardHref}
                />
              ))
            ) : (
              <p className="flex h-8 items-center pl-8 text-[11px] text-muted-foreground">
                No tasks
              </p>
            )}
          </CollapsibleContent>
        </Collapsible>
      ))}
    </div>
  );
}
