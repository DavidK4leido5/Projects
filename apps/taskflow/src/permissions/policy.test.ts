import { describe, expect, it } from "vitest";
import {
  ACTIONS,
  ForbiddenError,
  ROLE_ACTIONS,
  ROLES,
  USER_EDITABLE_TASK_FIELDS,
  assertCan,
  can,
  canAccessBoard,
  type Action,
  type PermissionResource,
  type PermissionUser,
  type Role,
} from "./policy";

const userFor = (role: Role, isActive = true): PermissionUser => ({
  id: "user-1",
  role,
  isActive,
});

const resourceFor = (_action: Action, role: Role): PermissionResource => ({
  boardId: "board-1",
  isMember: true,
  commentAuthorId: "user-1",
  targetUserId: "user-1",
  changedFields: [...USER_EDITABLE_TASK_FIELDS],
  currentAssigneeIds: ["user-1"],
  resultingAssigneeIds: ["user-1"],
  targetRole: role === "ADMIN" ? "ADMIN" : "USER",
});

const boardScopedActions: Action[] = [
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
];

describe("role action matrix", () => {
  const cases = ROLES.flatMap((role) =>
    Object.values(ACTIONS).map((action) => ({
      role,
      action,
      allowed: (ROLE_ACTIONS[role] as readonly Action[]).includes(action),
    })),
  );

  it.each(cases)("$role can $action = $allowed", ({ role, action, allowed }) => {
    const user = userFor(role);
    expect(can(user, action, resourceFor(action, role))).toBe(allowed);
  });
});

describe("board membership", () => {
  it.each(ROLES)("%s board-scoped action results without membership", (role) => {
    const user = userFor(role);
    for (const action of boardScopedActions) {
      if (!(ROLE_ACTIONS[role] as readonly Action[]).includes(action)) continue;
      expect(can(user, action, { ...resourceFor(action, role), isMember: false })).toBe(
        role === "ADMIN",
      );
    }
  });

  it("ADMIN can access boards without membership", () => {
    const admin = userFor("ADMIN");
    for (const action of boardScopedActions) {
      expect(can(admin, action, { ...resourceFor(action, "ADMIN"), isMember: false })).toBe(true);
    }
  });

  it("canAccessBoard follows admin and membership", () => {
    const memberBoards = new Set(["board-1"]);
    expect(canAccessBoard(userFor("USER"), "board-1", memberBoards)).toBe(true);
    expect(canAccessBoard(userFor("USER"), "board-2", memberBoards)).toBe(false);
    expect(canAccessBoard(userFor("PROJECT_MANAGER"), "board-2", memberBoards)).toBe(false);
    expect(canAccessBoard(userFor("ADMIN"), "board-2", memberBoards)).toBe(true);
  });
});

describe("ownership and field rules", () => {
  it("only the comment author can edit their own comment", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.commentUpdateOwn, {
        boardId: "board-1",
        isMember: true,
        commentAuthorId: "user-1",
      }),
    ).toBe(true);
    expect(
      can(user, ACTIONS.commentUpdateOwn, {
        boardId: "board-1",
        isMember: true,
        commentAuthorId: "user-2",
      }),
    ).toBe(false);
  });

  it("USER can self-assign but not assign others", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.taskAssignSelf, {
        boardId: "board-1",
        isMember: true,
        targetUserId: "user-1",
      }),
    ).toBe(true);
    expect(
      can(user, ACTIONS.taskAssignSelf, {
        boardId: "board-1",
        isMember: true,
        targetUserId: "user-2",
      }),
    ).toBe(false);
    expect(can(user, ACTIONS.taskAssignOthers, { boardId: "board-1", isMember: true })).toBe(false);
  });

  it("USER task updates are limited to the whitelist", () => {
    const user = userFor("USER");
    const base = { boardId: "board-1", isMember: true };
    expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: ["title"] })).toBe(false);
    expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: [] })).toBe(false);
    for (const field of USER_EDITABLE_TASK_FIELDS) {
      expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: [field] })).toBe(true);
    }
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...base,
        changedFields: ["status", "description", "priority"],
      }),
    ).toBe(true);
  });

  it("USER can edit the pull request URL but not task type or commit SHA", () => {
    const user = userFor("USER");
    const base = { boardId: "board-1", isMember: true };
    expect(USER_EDITABLE_TASK_FIELDS).toContain("pullRequestUrl");
    expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: ["pullRequestUrl"] })).toBe(
      true,
    );
    expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: ["taskType"] })).toBe(false);
    expect(can(user, ACTIONS.taskUpdate, { ...base, changedFields: ["commitSha"] })).toBe(false);
  });

  it("PROJECT_MANAGER and ADMIN can update non-whitelisted fields", () => {
    expect(
      can(userFor("PROJECT_MANAGER"), ACTIONS.taskUpdate, {
        boardId: "board-1",
        isMember: true,
        changedFields: ["title"],
      }),
    ).toBe(true);
    expect(
      can(userFor("ADMIN"), ACTIONS.taskUpdate, {
        changedFields: ["title"],
      }),
    ).toBe(true);
  });

  it("inactive users cannot do anything", () => {
    expect(can(userFor("ADMIN", false), ACTIONS.boardView)).toBe(false);
    expect(canAccessBoard(userFor("ADMIN", false), "board-1", new Set(["board-1"]))).toBe(false);
  });

  it("assertCan throws ForbiddenError", () => {
    expect(() => assertCan(userFor("USER"), ACTIONS.userManage)).toThrow(ForbiddenError);
  });
});
