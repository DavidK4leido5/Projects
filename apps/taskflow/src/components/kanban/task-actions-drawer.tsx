import { Check, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { StatusIcon } from "@/components/shared/status-icon";
import { AssigneePicker } from "@/components/task/assignee-picker";
import { useTaskPermissions } from "@/hooks/use-task-permissions";
import { cn } from "@/lib/utils";
import { getPriorityLabel, getTaskStatusLabel } from "@/lib/task-utils";
import { PRIORITIES, TASK_STATUSES } from "@/types/task";
import type { Member, Priority, Task, TaskStatus } from "@/types/task";
import type { TaskChanges } from "./types";

interface TaskActionsDrawerProps {
  task: Task | null;
  boardId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** INTEGRATION: persist the change through the update-task mutation. */
  onUpdateTask: (taskId: string, changes: TaskChanges) => void;
  /** INTEGRATION: persist through the delete-task mutation. */
  onDeleteTask: (taskId: string) => void;
  canDeleteTask?: boolean;
  canAssignOthers?: boolean;
  currentUser: Member;
}

export function TaskActionsDrawer({
  task,
  boardId,
  open,
  onOpenChange,
  onUpdateTask,
  onDeleteTask,
  canDeleteTask = true,
  canAssignOthers = true,
  currentUser,
}: TaskActionsDrawerProps) {
  const perms = useTaskPermissions(task, boardId);
  const canMove = Boolean(task) && perms.canMoveTask;
  const canChangePriority = Boolean(task) && perms.canUpdateField("priority");
  const canAssign = perms.canAssignSelf || perms.canAssignOthers;

  function changeAssignees(task: Task, memberIds: string[]) {
    if (!perms.canSetAssignees(memberIds)) return;
    onUpdateTask(task.id, { assigneeIds: memberIds });
  }

  function changeStatus(task: Task, status: TaskStatus) {
    if (!canMove) return;
    onUpdateTask(task.id, { status });
    // Apply optimistically and close right away; the board card has already
    // moved by the time the sheet animates out.
    onOpenChange(false);
  }

  function changePriority(task: Task, priority: Priority) {
    if (!canChangePriority) return;
    onUpdateTask(task.id, { priority });
    onOpenChange(false);
  }

  return (
    <Drawer open={open} onOpenChange={onOpenChange} showSwipeHandle>
      <DrawerContent className="max-h-[85dvh]">
        {task ? (
          <>
            <DrawerHeader className="px-4 pt-1 pb-2 text-left">
              <DrawerTitle className="text-[15px]">Task actions</DrawerTitle>
              <DrawerDescription className="line-clamp-1 text-xs">{task.title}</DrawerDescription>
            </DrawerHeader>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
              {canMove ? (
                <section className="border-t border-border/60 py-3 first:border-t-0">
                  <h3 className="mb-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Move to
                  </h3>
                  <div className="grid grid-cols-2 gap-1.5">
                    {TASK_STATUSES.map((status) => {
                      const active = task.status === status;
                      return (
                        <button
                          key={status}
                          type="button"
                          aria-pressed={active}
                          onClick={() => changeStatus(task, status)}
                          className={cn(
                            "flex h-9 items-center gap-2 rounded-lg border px-2 text-[13px] transition-colors",
                            active
                              ? "border-foreground/25 bg-muted font-medium"
                              : "border-border hover:bg-muted/60",
                          )}
                        >
                          <StatusIcon status={status} className="size-3.5" />
                          <span className="truncate">{getTaskStatusLabel(status)}</span>
                          {active ? (
                            <Check
                              className="ml-auto size-3.5 text-foreground"
                              aria-hidden="true"
                            />
                          ) : null}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {canChangePriority ? (
                <section className="border-t border-border/60 py-3">
                  <h3 className="mb-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Change priority
                  </h3>
                  <div className="flex flex-wrap gap-1.5">
                    {PRIORITIES.map((priority) => {
                      const active = task.priority === priority;
                      return (
                        <button
                          key={priority}
                          type="button"
                          aria-pressed={active}
                          onClick={() => changePriority(task, priority)}
                          className={cn(
                            "inline-flex h-8 items-center rounded-lg border px-2.5 text-[12px] transition-colors",
                            active
                              ? "border-foreground/25 bg-muted font-medium"
                              : "border-border hover:bg-muted/60",
                          )}
                        >
                          {getPriorityLabel(priority)}
                        </button>
                      );
                    })}
                  </div>
                </section>
              ) : null}

              {canAssign ? (
                <section className="border-t border-border/60 py-3">
                  <h3 className="mb-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                    Assign
                  </h3>
                  <AssigneePicker
                    boardId={boardId}
                    value={task.assignees}
                    onChange={(next) =>
                      changeAssignees(
                        task,
                        next.map((member) => member.id),
                      )
                    }
                    canAssignOthers={canAssignOthers}
                    currentUser={currentUser}
                  />
                </section>
              ) : null}

              {canDeleteTask && perms.canDeleteTask ? (
                <section className="border-t border-border/60 py-3">
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full"
                    onClick={() => {
                      if (!perms.canDeleteTask) return;
                      onDeleteTask(task.id);
                      onOpenChange(false);
                    }}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                    Delete task
                  </Button>
                </section>
              ) : null}
            </div>
          </>
        ) : null}
      </DrawerContent>
    </Drawer>
  );
}
