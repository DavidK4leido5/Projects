import type { BoardKind } from "@/types/board";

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
  "title",
  "subtitle",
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
    ACTIONS.boardCreate,
    ACTIONS.boardView,
    ACTIONS.boardUpdate,
    ACTIONS.boardDelete,
    ACTIONS.taskCreate,
    ACTIONS.taskView,
    ACTIONS.taskUpdate,
    ACTIONS.taskDelete,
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
  boardKind?: BoardKind;
  isBoardOwner?: boolean;
  isMember?: boolean;
  isAssignee?: boolean;
  taskCreatedBy?: string;
  /** The requested move changes the task's board, not just its status. */
  boardChanged?: boolean;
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

const PERSONAL_BLOCKED_ACTIONS = new Set<Action>([
  ACTIONS.boardMembersManage,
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

/** Actions a USER owns outright on their own personal board (the server scopes them to their board). */
const PERSONAL_OWNER_ACTIONS = new Set<Action>([
  ACTIONS.boardUpdate,
  ACTIONS.boardDelete,
  ACTIONS.columnManage,
  ACTIONS.taskCreate,
  ACTIONS.taskUpdate,
  ACTIONS.taskDelete,
  ACTIONS.taskMove,
]);

const ASSIGNEE_FIELD = "assignees";
const CROSS_BOARD_FIELD = "boardId";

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
    case ACTIONS.taskAssignSelf: {
      if (resource.targetUserId !== user.id) return false;
      // The assignee endpoint always supplies the current and resulting sets;
      // when present they must prove the change only touches the user.
      if (
        resource.currentAssigneeIds === undefined ||
        resource.resultingAssigneeIds === undefined
      ) {
        return true;
      }
      return passesUserAssigneeRules(user, resource);
    }
    case ACTIONS.taskAssignOthers:
      return user.role !== "USER";
    default:
      return true;
  }
}

/** A USER may only add or remove themselves; every other assignee must stay untouched. */
function passesUserAssigneeRules(user: PermissionUser, resource: PermissionResource): boolean {
  const current = resource.currentAssigneeIds ?? [];
  const next = resource.resultingAssigneeIds ?? [];
  const otherCurrent = current.filter((id) => id !== user.id);
  const otherNext = next.filter((id) => id !== user.id);
  return (
    otherCurrent.length === otherNext.length && otherCurrent.every((id) => otherNext.includes(id))
  );
}

function passesUserTaskUpdateRules(
  user: PermissionUser,
  resource: PermissionResource,
  isPersonalOwner: boolean,
): boolean {
  const fields = resource.changedFields ?? [];
  if (fields.length === 0) return false;
  // Cross-board moves are never available to a USER, not even a personal owner.
  if (fields.includes(CROSS_BOARD_FIELD)) return false;
  if (fields.includes(ASSIGNEE_FIELD)) {
    // Without the current and resulting sets there is no way to prove the change
    // only touches the user themselves, so deny rather than guess.
    if (resource.currentAssigneeIds === undefined || resource.resultingAssigneeIds === undefined) {
      return false;
    }
    if (!passesUserAssigneeRules(user, resource)) return false;
  }

  const editFields = fields.filter((field) => field !== ASSIGNEE_FIELD);
  // Self-assignment is the one task change allowed while unassigned: it is how a
  // USER claims a collaborative task, so it does not need the assignee gate.
  if (editFields.length === 0) return true;
  if (isPersonalOwner) return true;
  if (resource.isAssignee !== true) return false;

  const whitelist = new Set<string>(USER_EDITABLE_TASK_FIELDS);
  return editFields.every((field) => whitelist.has(field));
}

/**
 * USER-only rules layered on the role matrix: personal boards are managed by
 * their owner, collaborative edits need an assignee, and cross-board moves are
 * never allowed. Task creators get no exemption; taskCreatedBy is informational.
 */
function passesUserRules(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource,
  isPersonalOwner: boolean,
): boolean {
  switch (action) {
    case ACTIONS.boardUpdate:
    case ACTIONS.boardDelete:
    case ACTIONS.columnManage:
    case ACTIONS.taskCreate:
    case ACTIONS.taskDelete:
      return isPersonalOwner;
    case ACTIONS.taskMove:
      return isPersonalOwner || resource.isAssignee === true;
    case ACTIONS.taskUpdate:
      return passesUserTaskUpdateRules(user, resource, isPersonalOwner);
    default:
      return true;
  }
}

export function can(
  user: PermissionUser,
  action: Action,
  resource: PermissionResource = {},
): boolean {
  if (!user.isActive) return false;

  const isAdmin = user.role === "ADMIN";
  const isPersonal = resource.boardKind === "personal";
  const isPersonalOwner = isPersonal && resource.isBoardOwner === true;

  // Personal boards have no comments, watchers, mentions, or member management.
  if (isPersonal && PERSONAL_BLOCKED_ACTIONS.has(action)) return false;

  const ownerGrant = isPersonalOwner && PERSONAL_OWNER_ACTIONS.has(action);
  if (!ACTION_SETS.get(user.role)?.has(action) && !ownerGrant) return false;

  // USER board creation is personal-only in the UI; the server enforces the kind.
  if (
    action === ACTIONS.boardCreate &&
    user.role === "USER" &&
    resource.boardKind !== undefined &&
    resource.boardKind !== "personal"
  ) {
    return false;
  }

  if (requiresBoard(action)) {
    if (isPersonal) {
      if (!isPersonalOwner) return false;
    } else if (!isAdmin) {
      if (!resource.boardId || resource.isMember !== true) return false;
    }
  }

  if (action === ACTIONS.boardMembersManage && !isAdmin && resource.targetRole === "ADMIN") {
    return false;
  }

  // Only ADMIN and PROJECT_MANAGER may move a task to another board.
  if (action === ACTIONS.taskMove && user.role === "USER" && resource.boardChanged === true) {
    return false;
  }

  if (user.role === "USER" && !passesUserRules(user, action, resource, isPersonalOwner)) {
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
