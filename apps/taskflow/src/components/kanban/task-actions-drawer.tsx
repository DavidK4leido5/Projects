import { Check, Trash2 } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Drawer,
  DrawerContent,
  DrawerDescription,
  DrawerHeader,
  DrawerTitle,
} from "@/components/ui/drawer";
import { StatusIcon } from "@/components/shared/status-icon";
import { cn } from "@/lib/utils";
import {
  getAvatarGradient,
  getInitials,
  getPriorityLabel,
  getTaskStatusLabel,
} from "@/lib/task-utils";
import { PRIORITIES, TASK_STATUSES } from "@/types/task";
import type { Member, Task } from "@/types/task";
import type { TaskChanges } from "./types";

interface TaskActionsDrawerProps {
  task: Task | null;
  members: Member[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** INTEGRATION: persist the change through the update-task mutation. */
  onUpdateTask: (taskId: string, changes: TaskChanges) => void;
  /** INTEGRATION: persist through the delete-task mutation. */
  onDeleteTask: (taskId: string) => void;
  canDeleteTask?: boolean;
  canAssignOthers?: boolean;
  currentUserId: string;
}

export function TaskActionsDrawer({
  task,
  members,
  open,
  onOpenChange,
  onUpdateTask,
  onDeleteTask,
  canDeleteTask = true,
  canAssignOthers = true,
  currentUserId,
}: TaskActionsDrawerProps) {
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
                        onClick={() => onUpdateTask(task.id, { status })}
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
                          <Check className="ml-auto size-3.5 text-foreground" aria-hidden="true" />
                        ) : null}
                      </button>
                    );
                  })}
                </div>
              </section>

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
                        onClick={() => onUpdateTask(task.id, { priority })}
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

              <section className="border-t border-border/60 py-3">
                <h3 className="mb-2 text-[10px] font-semibold tracking-wide text-muted-foreground uppercase">
                  Assign
                </h3>
                <div className="flex flex-wrap gap-1.5">
                  {members
                    .filter((member) => canAssignOthers || member.id === currentUserId)
                    .map((member) => {
                      const active = task.assignees.some((assignee) => assignee.id === member.id);
                      const nextIds = canAssignOthers
                        ? active
                          ? task.assignees
                              .filter((assignee) => assignee.id !== member.id)
                              .map((assignee) => assignee.id)
                          : [...task.assignees.map((assignee) => assignee.id), member.id]
                        : active
                          ? task.assignees
                              .filter((assignee) => assignee.id !== currentUserId)
                              .map((assignee) => assignee.id)
                          : [...task.assignees.map((assignee) => assignee.id), currentUserId];
                      return (
                        <button
                          key={member.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => onUpdateTask(task.id, { assigneeIds: nextIds })}
                          className={cn(
                            "inline-flex h-7 items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-1 text-[11px] font-medium transition-colors",
                            active
                              ? "border-foreground/20 bg-foreground text-background"
                              : "border-border text-muted-foreground hover:text-foreground",
                          )}
                        >
                          <Avatar size="sm" className="size-5">
                            {member.avatarUrl ? (
                              <AvatarImage src={member.avatarUrl} alt={member.name} />
                            ) : null}
                            <AvatarFallback
                              className={cn(
                                "bg-gradient-to-br text-[9px] font-semibold",
                                getAvatarGradient(member.id),
                              )}
                            >
                              {getInitials(member.name)}
                            </AvatarFallback>
                          </Avatar>
                          {member.name.split(" ")[0]}
                        </button>
                      );
                    })}
                </div>
                {canAssignOthers ? null : (
                  <p className="mt-2 text-[10px] text-muted-foreground">
                    You can assign this task to yourself only.
                  </p>
                )}
              </section>

              {canDeleteTask ? (
                <section className="border-t border-border/60 py-3">
                  <Button
                    type="button"
                    variant="destructive"
                    className="w-full"
                    onClick={() => {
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
