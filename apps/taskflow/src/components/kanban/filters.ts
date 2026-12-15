import { daysUntil, isDueToday, isOverdue, parseDateOnly } from "@/lib/task-utils";
import type { Priority, Task, TaskStatus } from "@/types/task";
import { TASK_STATUSES } from "@/types/task";
import type { BoardFilters, DueFilter, GroupKey, SortKey } from "./types";

const PRIORITY_RANK: Record<Priority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

export const PRIORITY_ORDER: Priority[] = ["urgent", "high", "medium", "low"];

function matchesSearch(task: Task, query: string): boolean {
  return (
    task.title.toLowerCase().includes(query) ||
    (task.subtitle ?? "").toLowerCase().includes(query) ||
    (task.description ?? "").toLowerCase().includes(query) ||
    task.labels.some((label) => label.name.toLowerCase().includes(query)) ||
    task.assignees.some((member) => member.name.toLowerCase().includes(query))
  );
}

function matchesDue(task: Task, due: DueFilter): boolean {
  if (due === "any") return true;
  if (due === "none") return !task.dueDate;
  if (due === "today") return isDueToday(task);
  if (due === "overdue") return isOverdue(task);
  const days = daysUntil(task.dueDate);
  return days !== null && days <= 7;
}

export function hasActiveFilters(filters: BoardFilters, search: string): boolean {
  return (
    search.trim().length > 0 ||
    filters.assignees.length > 0 ||
    filters.priorities.length > 0 ||
    filters.labels.length > 0 ||
    filters.due !== "any"
  );
}

export function countActiveFilters(filters: BoardFilters): number {
  return (
    filters.assignees.length +
    filters.priorities.length +
    filters.labels.length +
    (filters.due === "any" ? 0 : 1)
  );
}

export function filterTasks(tasks: Task[], filters: BoardFilters, search: string): Task[] {
  const query = search.trim().toLowerCase();
  return tasks.filter((task) => {
    if (query && !matchesSearch(task, query)) return false;
    if (
      filters.assignees.length > 0 &&
      !task.assignees.some((member) => filters.assignees.includes(member.id))
    ) {
      return false;
    }
    if (filters.priorities.length > 0 && !filters.priorities.includes(task.priority)) return false;
    if (
      filters.labels.length > 0 &&
      !task.labels.some((label) => filters.labels.includes(label.id))
    ) {
      return false;
    }
    return matchesDue(task, filters.due);
  });
}

export function sortTasks(tasks: Task[], sort: SortKey): Task[] {
  if (sort === "default") return tasks;
  return [...tasks].sort((a, b) => {
    if (sort === "priority") {
      const diff = PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
      if (diff !== 0) return diff;
      return a.title.localeCompare(b.title);
    }
    if (sort === "due") {
      const aTime = dueSortValue(a.dueDate);
      const bTime = dueSortValue(b.dueDate);
      if (aTime !== bTime) return aTime - bTime;
      return a.title.localeCompare(b.title);
    }
    if (sort === "title") return a.title.localeCompare(b.title);
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });
}

function dueSortValue(dueDate?: string): number {
  if (!dueDate) return Number.POSITIVE_INFINITY;
  const time = parseDateOnly(dueDate).getTime();
  return Number.isNaN(time) ? Number.POSITIVE_INFINITY : time;
}

export interface TaskGroup {
  key: string;
  tasks: Task[];
}

export function groupTasks(tasks: Task[], group: GroupKey): TaskGroup[] {
  if (group === "priority") {
    return PRIORITY_ORDER.map((priority) => ({
      key: priority,
      tasks: tasks.filter((task) => task.priority === priority),
    }));
  }
  return (TASK_STATUSES as readonly TaskStatus[]).map((status) => ({
    key: status,
    tasks: tasks.filter((task) => task.status === status),
  }));
}
