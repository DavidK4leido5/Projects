export const ROLES = ["ADMIN", "PROJECT_MANAGER", "USER"] as const;
export type Role = (typeof ROLES)[number];

export const ACTIONS = {
  boardCreate: "board:create",
  boardView: "board:view",
  boardUpdate: "board:update",
  boardDelete: "board:delete",
  boardMembersManage: "board:members:manage",
  columnManage: "column:manage",
  taskCreate: "task:create",
  taskView: "task:view",
  taskUpdate: "task:update",
  taskDelete: "task:delete",
  taskMove: "task:move",
  taskAssignSelf: "task:assign:self",
  taskAssignOthers: "task:assign:others",
  commentCreate: "comment:create",
  commentView: "comment:view",
  commentUpdateOwn: "comment:update:own",
  commentUpdateAny: "comment:update:any",
  commentDeleteOwn: "comment:delete:own",
  commentDeleteAny: "comment:delete:any",
  commentResolveOwn: "comment:resolve:own",
  commentResolveAny: "comment:resolve:any",
  commentAssign: "comment:assign",
  commentPin: "comment:pin",
  userManage: "user:manage",
  auditView: "audit:view",
} as const;

export type Action = (typeof ACTIONS)[keyof typeof ACTIONS];

export const USER_EDITABLE_TASK_FIELDS = [
  "status",
  "description",
  "priority",
  "dueAt",
  "pullRequestUrl",
  "labels",
  "checklist",
  "attachments",
] as const;

export type UserEditableTaskField = (typeof USER_EDITABLE_TASK_FIELDS)[number];

export const ROLE_ACTIONS: Record<Role, readonly Action[]> = {
  ADMIN: Object.values(ACTIONS),
  PROJECT_MANAGER: [
    ACTIONS.boardCreate,
    ACTIONS.boardView,
    ACTIONS.boardUpdate,
    ACTIONS.boardDelete,
    ACTIONS.boardMembersManage,
    ACTIONS.columnManage,
    ACTIONS.taskCreate,
    ACTIONS.taskView,
    ACTIONS.taskUpdate,
    ACTIONS.taskDelete,
    ACTIONS.taskMove,
    ACTIONS.taskAssignSelf,
    ACTIONS.taskAssignOthers,
    ACTIONS.commentCreate,
    ACTIONS.commentView,
    ACTIONS.commentUpdateOwn,
    ACTIONS.commentUpdateAny,
    ACTIONS.commentDeleteOwn,
    ACTIONS.commentDeleteAny,
    ACTIONS.commentResolveOwn,
    ACTIONS.commentResolveAny,
    ACTIONS.commentAssign,
    ACTIONS.commentPin,
  ],
  USER: [
    ACTIONS.boardView,
    ACTIONS.taskView,
    ACTIONS.taskUpdate,
    ACTIONS.taskMove,
    ACTIONS.taskAssignSelf,
    ACTIONS.commentCreate,
    ACTIONS.commentView,
    ACTIONS.commentUpdateOwn,
    ACTIONS.commentDeleteOwn,
    ACTIONS.commentResolveOwn,
  ],
};

const ACTION_SETS = new Map<Role, Set<Action>>(
  ROLES.map((role) => [role, new Set(ROLE_ACTIONS[role])]),
);

export interface PermissionUser {
  id: string;
  role: Role;
  isActive: boolean;
}

export interface PermissionResource {
  boardId?: string;
  isMember?: boolean;
  commentAuthorId?: string;
  targetUserId?: string;
  targetRole?: Role;
  changedFields?: string[];
  currentAssigneeIds?: string[];
  resultingAssigneeIds?: string[];
}

export class ForbiddenError extends Error {
  readonly code = "FORBIDDEN";
  constructor(action: Action) {
    super("You do not have permission to " + action);
    this.name = "ForbiddenError";
  }
}

const BOARD_ACTIONS = new Set<Action>([
  ACTIONS.boardView,
  ACTIONS.boardUpdate,
  ACTIONS.boardDelete,
  ACTIONS.boardMembersManage,
  ACTIONS.columnManage,
]);

const TASK_ACTIONS = new Set<Action>([
  ACTIONS.taskView,
  ACTIONS.taskUpdate,
  ACTIONS.taskCreate,
  ACTIONS.taskDelete,
  ACTIONS.taskMove,
  ACTIONS.taskAssignSelf,
  ACTIONS.taskAssignOthers,
]);

const COMMENT_ACTIONS = new Set<Action>([
  ACTIONS.commentCreate,
  ACTIONS.commentView,
  ACTIONS.commentUpdateOwn,
  ACTIONS.commentUpdateAny,
  ACTIONS.commentDeleteOwn,
  ACTIONS.commentDeleteAny,
  ACTIONS.commentResolveOwn,
  ACTIONS.commentResolveAny,
  ACTIONS.commentAssign,
  ACTIONS.commentPin,
]);

function requiresBoard(action: Action): boolean {
  return BOARD_ACTIONS.has(action) || TASK_ACTIONS.has(action) || COMMENT_ACTIONS.has(action);
}

function hasOwnership(action: Action, user: PermissionUser, resource: PermissionResource): boolean {
  switch (action) {
    case ACTIONS.commentUpdateOwn:
    case ACTIONS.commentDeleteOwn:
    case ACTIONS.commentResolveOwn:
      return resource.commentAuthorId === user.id;
    case ACTIONS.commentUpdateAny:
    case ACTIONS.commentDeleteAny:
    case ACTIONS.commentResolveAny:
    case ACTIONS.commentAssign:
    case ACTIONS.commentPin:
      return user.role !== "USER";
    case ACTIONS.taskAssignSelf:
      return resource.targetUserId === user.id;
    case ACTIONS.taskAssignOthers:
      return user.role !== "USER";
    default:
      return true;
  }
}

function passesTaskFieldRules(user: PermissionUser, resource: PermissionResource): boolean {
  if (user.role !== "USER") return true;
  const fields = resource.changedFields ?? [];
  if (fields.length === 0) return false;
  const whitelist = new Set<string>(USER_EDITABLE_TASK_FIELDS);
  if (fields.some((field) => !whitelist.has(field))) return false;
  if (!fields.some((field) => field === "assignees")) return true;
  const current = resource.currentAssigneeIds ?? [];
  const next = resource.resultingAssigneeIds ?? [];
  const otherCurrent = current.filter((id) => id !== user.id);
  const otherNext = next.filter((id) => id !== user.id);
  return (
    otherCurrent.length === otherNext.length && otherCurrent.every((id) => otherNext.includes(id))
  );
}

export function can(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource = {},
): boolean {
  if (!user.isActive) return false;
  if (!ACTION_SETS.get(user.role)?.has(action)) return false;

  const isAdmin = user.role === "ADMIN";

  if (requiresBoard(action) && !isAdmin) {
    if (!resource.boardId || resource.isMember !== true) return false;
  }

  if (action === ACTIONS.boardMembersManage && !isAdmin && resource.targetRole === "ADMIN") {
    return false;
  }

  if (action === ACTIONS.taskUpdate && !passesTaskFieldRules(user, resource)) {
    return false;
  }

  return hasOwnership(action, user, resource);
}

export function canAccessBoard(
  user: PermissionUser,
  boardId: string,
  memberBoardIds: ReadonlySet<string>,
): boolean {
  return user.isActive && (user.role === "ADMIN" || memberBoardIds.has(boardId));
}

export function assertCan(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource = {},
): void {
  if (!can(user, action, resource)) throw new ForbiddenError(action);
}
