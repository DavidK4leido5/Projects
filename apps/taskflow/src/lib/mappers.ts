import { withBoardStats } from "@/lib/board-utils";
import type { ApiTask, BootstrapPayload } from "@/lib/api";
import type { Board } from "@/types/board";
import type { ChecklistItem, Member, Task, TaskComment, TaskLabel } from "@/types/task";
import type { Profile } from "@/types/collab";

const LABEL_COLORS: Record<string, string> = {
  violet: "#8b5cf6",
  blue: "#3b82f6",
  amber: "#f59e0b",
  emerald: "#10b981",
  rose: "#f43f5e",
  orange: "#f97316",
  slate: "#64748b",
};

export interface WorkspaceData {
  boards: Board[];
  tasks: Task[];
  labels: TaskLabel[];
  members: Profile[];
  currentUser: Profile;
}

/**
 * Task JSON also carries hasUnreadComments. Widened locally so the mapper does
 * not depend on the shared ApiTask row declaration being updated first.
 */
type ApiTaskWithUnread = ApiTask & { hasUnreadComments?: boolean };

function memberName(email: string): string {
  const local = email.split("@")[0] ?? email;
  return local
    .split(/[._-]/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function toMember(id: string, email: string): Member {
  return { id, name: memberName(email) || "Member" };
}

export function mapTask(task: ApiTaskWithUnread, memberMap: Map<string, Member>): Task {
  const checklist: ChecklistItem[] = (task.checklist ?? []).map((item) => ({
    id: item.id,
    label: item.label,
    completed: item.completed,
    commitSha: item.commitSha || undefined,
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
    taskType: task.taskType ?? "generic",
    pullRequestUrl: task.pullRequestUrl || undefined,
    assignees,
    labels: taskLabels,
    dueDate: task.dueAt ? task.dueAt.slice(0, 10) : undefined,
    checklist,
    commentsCount: task.commentsCount ?? 0,
    hasUnreadComments: task.hasUnreadComments === true,
    attachmentsCount: task.attachmentsCount ?? 0,
    createdAt: task.createdAt,
    activity: [],
  };
}

export function mapWorkspace(payload: BootstrapPayload): WorkspaceData {
  const me: Profile = {
    id: payload.user.id,
    email: payload.user.email,
    name: payload.user.name || memberName(payload.user.email),
    avatarUrl: payload.user.avatarUrl,
    role: payload.user.role ?? "USER",
    isActive: payload.user.isActive ?? true,
  };
  const memberMap = new Map<string, Member>([[me.id, me]]);
  for (const member of payload.members ?? []) {
    memberMap.set(member.id, member);
  }
  const tasks = payload.tasks.map((task) => mapTask(task, memberMap));

  return {
    currentUser: me,
    members: Array.from(memberMap.values()) as Profile[],
    labels: payload.labels.map((label) => ({
      id: label.id,
      name: label.name,
      color: LABEL_COLORS[label.tone] ?? LABEL_COLORS.slate,
    })),
    tasks,
    boards: payload.boards.map((board) =>
      withBoardStats(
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
          role: board.role ?? payload.user.role ?? "USER",
          memberCount: board.memberCount ?? 1,
          updatedAt: board.updatedAt,
          createdBy: board.createdBy,
        },
        tasks.filter((task) => task.boardId === board.id),
      ),
    ),
  };
}

export function mapComments(
  comments: Array<{
    id: string;
    seq: number;
    authorId: string;
    authorEmail: string;
    body: string;
    createdAt: string;
  }>,
  currentUser: Member,
): TaskComment[] {
  return comments.map((comment) => ({
    id: comment.id,
    seq: comment.seq,
    author:
      comment.authorId === currentUser.id
        ? currentUser
        : { id: comment.authorId, name: memberName(comment.authorEmail) || "Member" },
    body: comment.body,
    createdAt: comment.createdAt,
  }));
}
