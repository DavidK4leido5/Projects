import type { Priority, TaskStatus, TaskType } from "@/types/task";

export type BoardView = "board" | "list";
export type SortKey = "default" | "priority" | "due" | "title" | "created";
export type GroupKey = "status" | "priority";
export type DueFilter = "any" | "overdue" | "today" | "week" | "none";

export interface BoardFilters {
  assignees: string[];
  priorities: Priority[];
  labels: string[];
  due: DueFilter;
}

export const EMPTY_BOARD_FILTERS: BoardFilters = {
  assignees: [],
  priorities: [],
  labels: [],
  due: "any",
};

/** Values collected by the New Task form. */
export interface NewTaskValues {
  title: string;
  subtitle?: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  taskType: TaskType;
  pullRequestUrl?: string;
  dueDate?: string;
  assigneeIds: string[];
  labelIds: string[];
  checklist: Array<{ label: string; completed: boolean }>;
}

/** Inline edits made from the task actions drawer. */
export interface TaskChanges {
  status?: TaskStatus;
  priority?: Priority;
  assigneeIds?: string[];
}

export type BoardMenuAction = "rename" | "change-icon" | "duplicate" | "archive";
