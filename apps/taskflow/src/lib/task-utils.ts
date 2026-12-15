import { differenceInCalendarDays, format, formatDistanceToNowStrict, isSameDay } from "date-fns";
import type { ChecklistItem, Priority, Task, TaskStatus } from "@/types/task";

export function getTaskProgress(checklist: ChecklistItem[]): number {
  if (checklist.length === 0) return 0;
  return Math.round((checklist.filter((item) => item.completed).length / checklist.length) * 100);
}

export function getChecklistCount(task: Task): { completed: number; total: number } {
  return {
    completed: task.checklist.filter((item) => item.completed).length,
    total: task.checklist.length,
  };
}

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * Parse a due date as a local calendar date. Date-only strings (YYYY-MM-DD) are
 * built at local midnight so they never shift a day across timezones; full
 * timestamps (for example createdAt) still parse as instants.
 */
export function parseDateOnly(value: string): Date {
  const match = DATE_ONLY_PATTERN.exec(value.trim());
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  return new Date(value);
}

/** Format an instant as a local YYYY-MM-DD calendar date without a UTC shift. */
export function formatDateOnly(date: Date): string {
  return format(date, "yyyy-MM-dd");
}

export function isOverdue(task: Task, now = new Date()): boolean {
  if (!task.dueDate || task.status === "done") return false;
  const due = parseDateOnly(task.dueDate);
  return due.getTime() < now.getTime() && !isSameDay(due, now);
}

export function isDueToday(task: Task, now = new Date()): boolean {
  if (!task.dueDate || task.status === "done") return false;
  return isSameDay(parseDateOnly(task.dueDate), now);
}

export function formatDueDate(value?: string): string {
  if (!value) return "";
  return format(parseDateOnly(value), "MMM d");
}

export function formatRelativeTime(value: string): string {
  return formatDistanceToNowStrict(new Date(value), { addSuffix: true });
}

export function formatFullDate(value?: string): string {
  if (!value) return "No date";
  return format(parseDateOnly(value), "MMM d, yyyy");
}

export function dueTone(task: Task, now = new Date()): "overdue" | "today" | "normal" {
  if (isOverdue(task, now)) return "overdue";
  if (isDueToday(task, now)) return "today";
  return "normal";
}

export function getTaskStatusLabel(status: TaskStatus): string {
  return {
    backlog: "Backlog",
    todo: "To Do",
    in_progress: "In Progress",
    in_review: "In Review",
    done: "Done",
  }[status];
}

export function getPriorityLabel(priority: Priority): string {
  return { low: "Low", medium: "Medium", high: "High", urgent: "Urgent" }[priority];
}

export function getInitials(name: string): string {
  return name
    .split(" ")
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

const AVATAR_GRADIENTS = [
  "from-violet-200 via-fuchsia-200 to-rose-200 text-violet-950",
  "from-sky-200 via-cyan-100 to-emerald-200 text-sky-950",
  "from-amber-100 via-orange-200 to-rose-200 text-amber-950",
  "from-emerald-100 via-teal-200 to-cyan-200 text-emerald-950",
  "from-rose-100 via-pink-200 to-violet-200 text-rose-950",
  "from-slate-200 via-zinc-100 to-stone-200 text-slate-900",
];

export function getAvatarGradient(seed: string): string {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) % 997;
  }
  return AVATAR_GRADIENTS[hash % AVATAR_GRADIENTS.length] ?? AVATAR_GRADIENTS[0]!;
}

export function daysUntil(value?: string, now = new Date()): number | null {
  if (!value) return null;
  return differenceInCalendarDays(parseDateOnly(value), now);
}
