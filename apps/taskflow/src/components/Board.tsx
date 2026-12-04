import { CheckCircle2, CircleDashed, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useMemo } from "react";
import type { Task, TaskStatus } from "../lib/types";
import { TaskCard } from "./TaskCard";

interface BoardColumn {
  status: TaskStatus;
  title: string;
  empty: string;
  icon: LucideIcon;
}

const COLUMNS: BoardColumn[] = [
  {
    status: "todo",
    title: "To do",
    empty: "Nothing queued yet. Add a task and the flow starts moving.",
    icon: CircleDashed,
  },
  {
    status: "in_progress",
    title: "In progress",
    empty: "Nothing in motion. Start a card and it will land here.",
    icon: Timer,
  },
  {
    status: "done",
    title: "Done",
    empty: "Finished tasks collect here once they are complete.",
    icon: CheckCircle2,
  },
];

interface BoardProps {
  tasks: Task[];
  loading: boolean;
  busyTaskId: string | null;
  onMove: (task: Task, status: TaskStatus) => void;
  onDelete: (task: Task) => void;
}

export function Board({ tasks, loading, busyTaskId, onMove, onDelete }: BoardProps) {
  const grouped = useMemo(() => {
    const next: Record<TaskStatus, Task[]> = { todo: [], in_progress: [], done: [] };
    const sorted = [...tasks].sort(
      (left, right) => new Date(left.createdAt).getTime() - new Date(right.createdAt).getTime(),
    );

    for (const task of sorted) {
      next[task.status]?.push(task);
    }

    return next;
  }, [tasks]);

  return (
    <div className="board" aria-busy={loading}>
      {loading ? (
        <span className="sr-only" role="status">
          Loading tasks…
        </span>
      ) : null}

      {COLUMNS.map((column) => {
        const columnTasks = grouped[column.status];
        const ColumnIcon = column.icon;

        return (
          <section
            key={column.status}
            className="column"
            data-status={column.status}
            aria-labelledby={`column-${column.status}`}
          >
            <header className="column__head">
              <span className="column__dot" aria-hidden="true" />
              <h3 id={`column-${column.status}`}>{column.title}</h3>
              <span className="column__count" aria-label={`${columnTasks.length} tasks`}>
                {columnTasks.length}
              </span>
            </header>

            <div className="column__list">
              {loading ? (
                <>
                  <span className="skeleton-card" aria-hidden="true" />
                  <span className="skeleton-card" aria-hidden="true" />
                </>
              ) : columnTasks.length === 0 ? (
                <div className="empty">
                  <ColumnIcon size={20} aria-hidden="true" />
                  <p>{column.empty}</p>
                </div>
              ) : (
                columnTasks.map((task) => (
                  <TaskCard
                    key={task.id}
                    task={task}
                    busy={busyTaskId === task.id}
                    onMove={onMove}
                    onDelete={onDelete}
                  />
                ))
              )}
            </div>
          </section>
        );
      })}
    </div>
  );
}
