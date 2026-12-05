import { Code2, Pencil } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Input } from "@/components/ui/input";
import { getTaskStatusLabel } from "@/lib/task-utils";
import type { Task, TaskStatus } from "@/types/task";
import { TaskCompactStepper, TaskProgressRing, TaskStatusStepper } from "./task-progress";

interface TaskHeroProps {
  task: Task;
  progress: number;
  completed: number;
  total: number;
  onTitleChange: (title: string) => void;
  onStatusChange: (status: TaskStatus) => void;
  canEditTitle?: boolean;
  canChangeStatus?: boolean;
  pending?: boolean;
}

/**
 * Task hero: editable large title plus the rounded-xl progress card that holds
 * the completion ring and the five-stage status stepper.
 */
export function TaskHero({
  task,
  progress,
  completed,
  total,
  onTitleChange,
  onStatusChange,
  canEditTitle = true,
  canChangeStatus = true,
  pending,
}: TaskHeroProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(task.title);

  function startEditing() {
    setDraft(task.title);
    setEditing(true);
  }

  function saveTitle() {
    const next = draft.trim();
    if (!next) return;
    onTitleChange(next);
    setEditing(false);
  }

  function cancelEditing() {
    setDraft(task.title);
    setEditing(false);
  }

  return (
    <section aria-labelledby="task-title" className="min-w-0">
      <div className="group/title">
        {task.taskType === "developer" ? (
          <Badge
            variant="outline"
            className="mb-2 h-5 gap-1 border-border/70 px-1.5 text-[10px] font-medium text-muted-foreground"
          >
            <Code2 className="size-3" aria-hidden="true" />
            Developer task
          </Badge>
        ) : null}
        {editing ? (
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              saveTitle();
            }}
          >
            <label htmlFor="task-title-input" className="sr-only">
              Task title
            </label>
            <Input
              id="task-title-input"
              autoFocus
              value={draft}
              aria-invalid={draft.trim().length === 0}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Escape") {
                  event.preventDefault();
                  cancelEditing();
                }
              }}
              className="h-auto min-w-0 flex-1 basis-56 border-0 bg-transparent px-0 py-0 text-[20px] font-semibold leading-tight tracking-[-0.01em] shadow-none focus-visible:ring-0 md:text-[26px]"
            />
            <div className="flex shrink-0 items-center gap-1.5">
              <Button type="submit" size="sm" disabled={draft.trim().length === 0 || pending}>
                Save
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={cancelEditing}>
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex items-start gap-1.5">
            {canEditTitle ? (
              <>
                <h1
                  id="task-title"
                  className="min-w-0 break-words text-[20px] font-semibold leading-tight tracking-[-0.01em] md:text-[26px]"
                >
                  {task.title}
                </h1>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-xs"
                  onClick={startEditing}
                  aria-label="Edit task title"
                  className="mt-1 shrink-0 text-muted-foreground transition-opacity md:opacity-0 md:group-hover/title:opacity-100 md:focus-visible:opacity-100"
                >
                  <Pencil className="size-3.5" aria-hidden="true" />
                </Button>
              </>
            ) : (
              <Tooltip>
                <TooltipTrigger
                  render={
                    <h1
                      id="task-title"
                      tabIndex={0}
                      className="min-w-0 rounded-sm break-words text-[20px] font-semibold leading-tight tracking-[-0.01em] outline-none focus-visible:ring-2 focus-visible:ring-ring/50 md:text-[26px]"
                    />
                  }
                >
                  {task.title}
                </TooltipTrigger>
                <TooltipContent>
                  You do not have permission to edit this task. Assigned members, board owners, and
                  project managers can edit it.
                </TooltipContent>
              </Tooltip>
            )}
          </div>
        )}
        {task.subtitle ? (
          <p className="mt-1 text-[11px] text-muted-foreground">{task.subtitle}</p>
        ) : null}
      </div>

      <div className="mt-4 rounded-xl border border-border/70 bg-muted/30 p-3.5 md:p-4">
        <div className="flex items-center gap-3.5 md:gap-5">
          <TaskProgressRing progress={progress} completed={completed} total={total} />
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium leading-snug">
              {total === 0 ? "No steps yet" : `${progress}% complete`}
              <span className="font-normal text-muted-foreground">
                {total === 0
                  ? " · add your first step to track progress"
                  : ` · ${completed} of ${total} steps done`}
              </span>
            </p>
            <p className="mt-1 text-[11px] text-muted-foreground">
              Status · <span className="text-foreground/80">{getTaskStatusLabel(task.status)}</span>
            </p>
          </div>
        </div>
        <div className="mt-3 hidden border-t border-border/60 pt-3 md:block">
          <TaskStatusStepper
            status={task.status}
            onStatusChange={onStatusChange}
            disabled={!canChangeStatus}
          />
        </div>
        <div className="mt-3">
          <TaskCompactStepper
            status={task.status}
            onStatusChange={onStatusChange}
            disabled={!canChangeStatus}
          />
        </div>
      </div>
    </section>
  );
}
