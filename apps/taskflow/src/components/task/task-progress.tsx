import { Check } from "lucide-react";
import { getTaskStatusLabel } from "@/lib/task-utils";
import { cn } from "@/lib/utils";
import { TASK_STATUSES, type TaskStatus } from "@/types/task";

const RING_RADIUS = 40;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

interface TaskProgressRingProps {
  progress: number;
  completed: number;
  total: number;
  className?: string;
}

/**
 * Circular completion ring for the task hero. The ring is decorative; the
 * wrapper owns the progressbar semantics so screen readers get one announcement
 * with the checklist totals instead of per-SVG noise.
 */
export function TaskProgressRing({ progress, completed, total, className }: TaskProgressRingProps) {
  const complete = total > 0 && progress >= 100;
  const valueText =
    total === 0
      ? "No checklist steps yet"
      : `${progress}% complete, ${completed} of ${total} steps done`;

  return (
    <div
      role="progressbar"
      aria-label="Task completion"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={total === 0 ? 0 : progress}
      aria-valuetext={valueText}
      className={cn(
        "relative flex size-[72px] shrink-0 items-center justify-center lg:size-24",
        className,
      )}
    >
      <svg
        viewBox="0 0 96 96"
        className="size-full -rotate-90"
        aria-hidden="true"
        focusable="false"
      >
        <circle
          cx="48"
          cy="48"
          r={RING_RADIUS}
          fill="none"
          strokeWidth={7}
          className="stroke-border"
        />
        <circle
          cx="48"
          cy="48"
          r={RING_RADIUS}
          fill="none"
          strokeWidth={7}
          strokeLinecap="round"
          strokeDasharray={RING_CIRCUMFERENCE}
          strokeDashoffset={RING_CIRCUMFERENCE * (1 - (total === 0 ? 0 : progress) / 100)}
          className={cn(
            "motion-safe:transition-[stroke-dashoffset] motion-safe:duration-500 motion-safe:ease-out",
            complete ? "stroke-emerald-500" : "stroke-primary",
          )}
        />
      </svg>
      <span className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        {complete ? (
          <Check
            className="size-6 text-emerald-600 md:size-7"
            strokeWidth={2.5}
            aria-hidden="true"
          />
        ) : (
          <span className="text-lg font-semibold tabular-nums leading-none md:text-xl">
            {progress}%
          </span>
        )}
      </span>
    </div>
  );
}

interface TaskStatusStepperProps {
  status: TaskStatus;
  onStatusChange: (status: TaskStatus) => void;
  disabled?: boolean;
}

/**
 * Five-stage status stepper. Completed stages get a check, the current stage is
 * highlighted, future stages stay muted. Every stage is a button so the stepper
 * doubles as a quick status switcher on desktop.
 */
export function TaskStatusStepper({
  status,
  onStatusChange,
  disabled = false,
}: TaskStatusStepperProps) {
  const currentIndex = TASK_STATUSES.indexOf(status);

  return (
    <ol className="flex items-start" aria-label="Task status">
      {TASK_STATUSES.map((stage, index) => {
        const state =
          index < currentIndex ? "complete" : index === currentIndex ? "current" : "upcoming";
        const label = getTaskStatusLabel(stage);

        return (
          <li key={stage} className="relative flex min-w-0 flex-1 flex-col items-center">
            {index < TASK_STATUSES.length - 1 ? (
              <span
                aria-hidden="true"
                className={cn(
                  "absolute top-[11px] left-1/2 h-px w-full",
                  index < currentIndex ? "bg-primary/60" : "bg-border",
                )}
              />
            ) : null}
            <button
              type="button"
              disabled={disabled}
              onClick={() => onStatusChange(stage)}
              aria-label={`Set status to ${label}`}
              aria-current={index === currentIndex ? "step" : undefined}
              className={cn(
                "relative z-10 flex size-[22px] items-center justify-center rounded-full border transition-colors",
                "focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                "disabled:cursor-default disabled:opacity-60",
                state === "complete" &&
                  "border-primary bg-primary text-primary-foreground hover:bg-primary/90",
                state === "current" &&
                  "border-primary bg-background text-primary ring-2 ring-primary/15",
                state === "upcoming" &&
                  "border-border bg-background text-muted-foreground hover:border-muted-foreground/50",
              )}
            >
              {state === "complete" ? (
                <Check className="size-3" strokeWidth={3} aria-hidden="true" />
              ) : (
                <span
                  aria-hidden="true"
                  className={cn(
                    "rounded-full bg-current",
                    state === "current" ? "size-2" : "size-1.5",
                  )}
                />
              )}
            </button>
            <span
              className={cn(
                "mt-1.5 max-w-full text-center text-[10px] leading-tight",
                state === "current" ? "font-medium text-foreground" : "text-muted-foreground",
                state === "upcoming" && "text-muted-foreground/70",
              )}
            >
              {label}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Compact stepper for the mobile progress card: five lozenges with the current
 * stage label underneath. Same buttons, smaller surface.
 */
export function TaskCompactStepper({
  status,
  onStatusChange,
  disabled = false,
}: TaskStatusStepperProps) {
  const currentIndex = TASK_STATUSES.indexOf(status);

  return (
    <div className="md:hidden">
      <div className="flex items-center gap-1" role="group" aria-label="Task status">
        {TASK_STATUSES.map((stage, index) => (
          <button
            key={stage}
            type="button"
            disabled={disabled}
            onClick={() => onStatusChange(stage)}
            aria-label={`Set status to ${getTaskStatusLabel(stage)}`}
            aria-current={index === currentIndex ? "step" : undefined}
            className="flex h-6 flex-1 items-center rounded-full focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-default disabled:opacity-60"
          >
            <span
              aria-hidden="true"
              className={cn(
                "h-1.5 w-full rounded-full transition-colors",
                index <= currentIndex ? "bg-primary" : "bg-border",
              )}
            />
          </button>
        ))}
      </div>
      <p className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
        <span className="font-medium text-foreground">{getTaskStatusLabel(status)}</span>
        <span className="text-muted-foreground">
          Step {currentIndex + 1} of {TASK_STATUSES.length}
        </span>
      </p>
    </div>
  );
}
