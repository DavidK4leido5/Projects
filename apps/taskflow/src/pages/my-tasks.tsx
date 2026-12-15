import { Link } from "@/components/shared/app-link";
import { CalendarClock, CircleDashed, ListChecks, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/shared/empty-state";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  formatDueDate,
  getInitials,
  isDueToday,
  isOverdue,
  parseDateOnly,
} from "@/lib/task-utils";
import { statusStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";

interface StatProps {
  icon: typeof CalendarClock;
  label: string;
  value: number;
  tone: string;
}

function Stat({ icon: Icon, label, value, tone }: StatProps) {
  return (
    <div className="rounded-xl border border-border/70 bg-background px-3 py-2.5">
      <span className={cn("mb-2 flex size-6 items-center justify-center rounded-md", tone)}>
        <Icon className="size-3.5" aria-hidden="true" />
      </span>
      <span className="block text-[18px] font-semibold leading-none tabular-nums text-foreground">
        {value}
      </span>
      <span className="mt-1 block text-[10.5px] text-muted-foreground">{label}</span>
    </div>
  );
}

export default function MyTasksPage() {
  const { boards, tasks, currentUser } = useWorkspace();
  const now = new Date();
  const boardsById = new Map(boards.map((board) => [board.id, board]));
  const myTasks = tasks
    .filter((task) => task.assignees.some((member) => member.id === currentUser.id))
    .sort(
      (a, b) =>
        parseDateOnly(a.dueDate ?? "9999-12-31").getTime() -
        parseDateOnly(b.dueDate ?? "9999-12-31").getTime(),
    );
  const openTasks = myTasks.filter((task) => task.status !== "done");
  const dueToday = openTasks.filter((task) => isDueToday(task, now)).length;
  const overdue = openTasks.filter((task) => isOverdue(task, now)).length;
  const inProgress = openTasks.filter((task) => task.status === "in_progress").length;

  return (
    <section className="flex w-full flex-1 flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <p className="text-[12px] text-muted-foreground">
            Tasks assigned to you across {boards.length} boards.
          </p>
        </div>
        <span className="rounded-full border border-border/70 bg-background px-2 py-0.5 text-[10.5px] font-medium text-muted-foreground">
          {openTasks.length} open
        </span>
      </header>

      <div className="grid grid-cols-3 gap-2">
        <Stat
          icon={CalendarClock}
          label="Due today"
          value={dueToday}
          tone="bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300"
        />
        <Stat
          icon={TriangleAlert}
          label="Overdue"
          value={overdue}
          tone="bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300"
        />
        <Stat
          icon={CircleDashed}
          label="In progress"
          value={inProgress}
          tone="bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300"
        />
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-[10.5px] font-semibold tracking-[0.08em] text-muted-foreground/70 uppercase">
            Up next
          </h2>
          <Link
            href="/boards"
            className="text-[11px] text-muted-foreground transition-colors hover:text-foreground"
          >
            All boards
          </Link>
        </div>

        {openTasks.length === 0 ? (
          <EmptyState
            icon={ListChecks}
            title="Nothing assigned to you"
            description="When teammates assign work, it will show up here."
          />
        ) : (
          <div className="flex flex-col gap-1.5">
            {openTasks.slice(0, 6).map((task) => {
              const board = boardsById.get(task.boardId);
              const overdueTask = isOverdue(task, now);
              const dueTodayTask = isDueToday(task, now);
              return (
                <Link
                  key={task.id}
                  href={`/boards/${task.boardId}/tasks/${task.id}`}
                  className="flex items-center gap-3 rounded-xl border border-border/70 bg-background px-3 py-2.5 transition-colors hover:bg-muted/40"
                >
                  <span
                    className={cn(
                      "flex size-7 shrink-0 items-center justify-center rounded-lg text-[10px] font-semibold",
                      "bg-muted text-muted-foreground",
                    )}
                    aria-hidden="true"
                  >
                    {board ? getInitials(board.name).slice(0, 1) : "•"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium text-foreground">
                      {task.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">
                      {board?.name ?? "Board"}
                      {task.dueDate ? (
                        <span
                          className={cn(
                            overdueTask && "text-rose-600 dark:text-rose-400",
                            dueTodayTask && "text-amber-600 dark:text-amber-400",
                          )}
                        >
                          {" · "}
                          {overdueTask
                            ? `Overdue · ${formatDueDate(task.dueDate)}`
                            : dueTodayTask
                              ? "Due today"
                              : `Due ${formatDueDate(task.dueDate)}`}
                        </span>
                      ) : null}
                    </span>
                  </span>
                  <Badge
                    variant="secondary"
                    className={cn(
                      "h-5 shrink-0 rounded-full border-0 px-2 text-[10px] font-medium",
                      statusStyles[task.status].soft,
                    )}
                  >
                    {statusStyles[task.status].label}
                  </Badge>
                </Link>
              );
            })}
          </div>
        )}

        {openTasks.length > 6 ? (
          <p className="text-[11px] text-muted-foreground">
            Showing 6 of {openTasks.length} open tasks.
          </p>
        ) : null}
      </section>
    </section>
  );
}
