import type { Role } from "@/permissions/policy";

export const TASK_STATUSES = ["backlog", "todo", "in_progress", "in_review", "done"] as const;

export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export type Priority = (typeof PRIORITIES)[number];

export const TASK_TYPES = ["generic", "developer"] as const;
export type TaskType = (typeof TASK_TYPES)[number];

export interface ChecklistItem {
  id: string;
  label: string;
  completed: boolean;
  commitSha?: string;
}

export interface Member {
  id: string;
  name: string;
  email?: string;
  avatarUrl?: string;
  role?: Role;
}

export interface TaskLabel {
  id: string;
  name: string;
  color: string;
}

export interface ActivityEntry {
  id: string;
  text: string;
  at: string;
  actor?: Member;
}

export interface Task {
  id: string;
  boardId: string;
  title: string;
  subtitle?: string;
  description?: string;
  status: TaskStatus;
  priority: Priority;
  taskType: TaskType;
  pullRequestUrl?: string;
  assignees: Member[];
  labels: TaskLabel[];
  dueDate?: string;
  checklist: ChecklistItem[];
  commentsCount: number;
  attachmentsCount: number;
  createdAt: string;
  activity: ActivityEntry[];
}

export interface TaskComment {
  id: string;
  author: Member;
  body: string;
  createdAt: string;
}
