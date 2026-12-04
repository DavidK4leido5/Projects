import { withBoardStats } from "@/lib/board-utils";
import type { Board } from "@/types/board";
import type { ChecklistItem, Member, Task, TaskLabel } from "@/types/task";
import { taskflowApi, type ApiTask, type BootstrapPayload } from "@/lib/api";

const LABEL_COLORS: Record<string, string> = {
  violet: "#8b5cf6",
  blue: "#3b82f6",
  amber: "#f59e0b",
  emerald: "#10b981",
  rose: "#f43f5e",
  orange: "#f97316",
  slate: "#64748b",
};

export let currentUser: Member = { id: "", name: "You" };
export let members: Member[] = [];
export let boards: Board[] = [];
export let tasks: Task[] = [];
export let labels: TaskLabel[] = [];

export const workspace = { name: "Taskflow", label: "Northstar Studio" };

function memberName(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function toMember(id: string, email: string): Member {
  return { id, name: memberName(email) || "Member" };
}

function toTask(task: ApiTask, memberMap: Map<string, Member>): Task {
  const checklist: ChecklistItem[] = (task.checklist ?? []).map((item) => ({
    id: item.id,
    label: item.label,
    completed: item.completed,
  }));

  const taskLabels: TaskLabel[] = (task.labels ?? []).map((label) => ({
    id: label.id,
    name: label.name,
    color: LABEL_COLORS[label.tone] ?? LABEL_COLORS.slate,
  }));

  const assignees = (task.assignees ?? []).map((assignee) => {
    const member = memberMap.get(assignee.userId) ?? toMember(assignee.userId, assignee.email);
    memberMap.set(member.id, member);
    return member;
  });

  return {
    id: task.id,
    boardId: task.boardId,
    title: task.title,
    subtitle: task.subtitle || undefined,
    description: task.description || undefined,
    status: task.status,
    priority: task.priority,
    assignees,
    labels: taskLabels,
    dueDate: task.dueAt ? task.dueAt.slice(0, 10) : undefined,
    checklist,
    commentsCount: task.commentsCount ?? 0,
    attachmentsCount: 0,
    createdAt: task.createdAt,
    activity: [],
  };
}

export function hydrateStore(payload: BootstrapPayload) {
  const me = toMember(payload.user.id, payload.user.email);
  currentUser = me;
  workspace.name = "Taskflow";

  const memberMap = new Map<string, Member>([[me.id, me]]);
  const nextTasks = payload.tasks.map((task) => toTask(task, memberMap));
  const nextMembers = Array.from(memberMap.values());
  members = nextMembers;

  labels = payload.labels.map((label) => ({
    id: label.id,
    name: label.name,
    color: LABEL_COLORS[label.tone] ?? LABEL_COLORS.slate,
  }));

  tasks = nextTasks;
  boards = payload.boards.map((board) => {
    const boardTasks = nextTasks.filter((task) => task.boardId === board.id);
    return withBoardStats(
      {
        id: board.id,
        name: board.name,
        description: board.description || undefined,
        kind: board.kind,
        icon: board.icon,
        tint: board.tint as Board["tint"],
        pinned: board.pinned,
        archived: board.archived,
        members: [me],
        updatedAt: board.updatedAt,
        createdBy: board.createdBy,
      },
      boardTasks,
    );
  });
}

export async function syncStore(): Promise<void> {
  const payload = await taskflowApi.bootstrap();
  hydrateStore(payload);
}

export function getBoardById(boardId: string): Board | undefined {
  return boards.find((board) => board.id === boardId);
}

export function getTaskById(taskId: string): Task | undefined {
  return tasks.find((task) => task.id === taskId);
}

export function getTasksForBoard(boardId: string): Task[] {
  return tasks.filter((task) => task.boardId === boardId);
}

export function refreshBoardStats() {
  boards = boards.map((board) =>
    withBoardStats(
      board,
      tasks.filter((task) => task.boardId === board.id),
    ),
  );
}
