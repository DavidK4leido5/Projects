import { clsx } from "clsx";
import {
  ArrowLeft,
  ArrowRight,
  BellRing,
  CalendarDays,
  Check,
  Loader2,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { formatDueDate, formatFullDate } from "../lib/format";
import type { Task, TaskStatus } from "../lib/types";

const PRIORITY_LABELS: Record<Task["priority"], string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
};

interface TaskCardProps {
  task: Task;
  busy: boolean;
  onMove: (task: Task, status: TaskStatus) => void;
  onDelete: (task: Task) => void;
}

export function TaskCard({ task, busy, onMove, onDelete }: TaskCardProps) {
  const titleId = `task-${task.id}-title`;
  const dueAt = task.dueAt;
  const due = dueAt ? formatDueDate(dueAt) : null;
  const hasMeta = Boolean(due || task.notifyEmail);

  return (
    <article
      className="task-card"
      data-busy={busy}
      data-status={task.status}
      aria-labelledby={titleId}
    >
      <div className="task-card__top">
        <span
          className={clsx("chip", `chip--${task.priority}`)}
          aria-label={`${PRIORITY_LABELS[task.priority]} priority`}
        >
          {PRIORITY_LABELS[task.priority]}
        </span>
        <button
          type="button"
          className="icon-btn icon-btn--sm task-card__delete"
          onClick={() => onDelete(task)}
          aria-label={`Delete task: ${task.title}`}
          disabled={busy}
        >
          <Trash2 size={15} aria-hidden="true" />
        </button>
      </div>

      <h4 id={titleId} className="task-card__title">
        {task.title}
      </h4>

      {task.description ? <p className="task-card__description">{task.description}</p> : null}

      {hasMeta ? (
        <div className="task-card__meta">
          {due && dueAt ? (
            <span
              className={clsx("meta-item", due.overdue && "is-overdue")}
              title={formatFullDate(dueAt)}
            >
              <CalendarDays size={13} aria-hidden="true" />
              <span>
                {due.overdue ? "Overdue" : "Due"} {due.date}
                {due.time ? `, ${due.time}` : ""}
              </span>
            </span>
          ) : null}

          {task.notifyEmail ? (
            <span
              className="meta-item meta-item--notify"
              title={`Email notification to ${task.notifyEmail}`}
            >
              <BellRing size={13} aria-hidden="true" />
              <span className="meta-item__truncate">{task.notifyEmail}</span>
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="task-card__actions">
        {busy ? (
          <span className="task-card__working" role="status">
            <Loader2 className="spin" size={14} aria-hidden="true" />
            Updating…
          </span>
        ) : task.status === "todo" ? (
          <button
            type="button"
            className="btn btn--sm btn--primary"
            onClick={() => onMove(task, "in_progress")}
          >
            Start
            <ArrowRight size={14} aria-hidden="true" />
          </button>
        ) : task.status === "in_progress" ? (
          <>
            <button
              type="button"
              className="btn btn--sm btn--primary"
              onClick={() => onMove(task, "done")}
            >
              <Check size={14} aria-hidden="true" />
              Complete
            </button>
            <button
              type="button"
              className="btn btn--sm btn--ghost"
              onClick={() => onMove(task, "todo")}
            >
              <ArrowLeft size={14} aria-hidden="true" />
              Move back
            </button>
          </>
        ) : (
          <button
            type="button"
            className="btn btn--sm btn--ghost"
            onClick={() => onMove(task, "todo")}
          >
            <RotateCcw size={14} aria-hidden="true" />
            Reopen
          </button>
        )}
      </div>
    </article>
  );
}
