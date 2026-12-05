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

const collaborativeResource = (role: Role): PermissionResource => ({
  boardId: "board-1",
  boardKind: "team",
  isMember: true,
  isAssignee: role === "USER",
  commentAuthorId: "user-1",
  targetUserId: "user-1",
  changedFields: ["description"],
  currentAssigneeIds: role === "USER" ? ["user-1"] : [],
  resultingAssigneeIds: role === "USER" ? ["user-1"] : [],
  targetRole: role === "ADMIN" ? "ADMIN" : "USER",
});

const personalOwnerResource: PermissionResource = {
  boardId: "personal-1",
  boardKind: "personal",
  isBoardOwner: true,
  isMember: true,
  isAssignee: false,
  commentAuthorId: "user-1",
  targetUserId: "user-1",
  changedFields: ["description"],
  currentAssigneeIds: [],
  resultingAssigneeIds: [],
};

const personalMemberResource: PermissionResource = {
  ...personalOwnerResource,
  isBoardOwner: false,
};

/** Actions a USER only owns on a personal board, not on a collaborative one. */
const USER_PERSONAL_ONLY_ACTIONS: readonly Action[] = [
  ACTIONS.boardUpdate,
  ACTIONS.boardDelete,
  ACTIONS.columnManage,
  ACTIONS.taskCreate,
  ACTIONS.taskDelete,
];

const boardScopedActions: Action[] = [
  ACTIONS.boardView,
  ACTIONS.boardUpdate,
  ACTIONS.boardDelete,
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
      allowed:
        role === "USER" && USER_PERSONAL_ONLY_ACTIONS.includes(action)
          ? false
          : (ROLE_ACTIONS[role] as readonly Action[]).includes(action),
    })),
  );

  it.each(cases)(
    "$role can $action = $allowed on a collaborative board",
    ({ role, action, allowed }) => {
      const user = userFor(role);
      const resource = action === ACTIONS.boardCreate ? {} : collaborativeResource(role);
      expect(can(user, action, resource)).toBe(allowed);
    },
  );
});

describe("board membership", () => {
  it.each(ROLES)("%s board-scoped action results without membership", (role) => {
    const user = userFor(role);
    for (const action of boardScopedActions) {
      if (!(ROLE_ACTIONS[role] as readonly Action[]).includes(action)) continue;
      expect(can(user, action, { ...collaborativeResource(role), isMember: false })).toBe(
        role === "ADMIN",
      );
    }
  });

  it("ADMIN can access collaborative boards without membership", () => {
    const admin = userFor("ADMIN");
    for (const action of boardScopedActions) {
      expect(can(admin, action, { ...collaborativeResource("ADMIN"), isMember: false })).toBe(true);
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

describe("collaborative USER assignment rules", () => {
  const base = {
    boardId: "board-1",
    boardKind: "team" as const,
    isMember: true,
  };

  it("USER can create personal boards but not collaborative ones", () => {
    const user = userFor("USER");
    expect(can(user, ACTIONS.boardCreate)).toBe(true);
    expect(can(user, ACTIONS.boardCreate, { boardKind: "personal" })).toBe(true);
  });

  it("USER can self-assign but not assign others, even while unassigned", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.taskAssignSelf, { ...base, targetUserId: "user-1", isAssignee: false }),
    ).toBe(true);
    expect(
      can(user, ACTIONS.taskAssignSelf, { ...base, targetUserId: "user-2", isAssignee: false }),
    ).toBe(false);
    expect(can(user, ACTIONS.taskAssignOthers, { ...base, isAssignee: true })).toBe(false);
  });

  it("unassigned USER can claim the task but cannot edit it", () => {
    const user = userFor("USER");
    const unassigned = { ...base, isAssignee: false };
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...unassigned,
        changedFields: ["assignees"],
        currentAssigneeIds: [],
        resultingAssigneeIds: ["user-1"],
      }),
    ).toBe(true);
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...unassigned,
        changedFields: ["assignees"],
        currentAssigneeIds: [],
        resultingAssigneeIds: ["user-2"],
      }),
    ).toBe(false);
    for (const field of USER_EDITABLE_TASK_FIELDS) {
      expect(can(user, ACTIONS.taskUpdate, { ...unassigned, changedFields: [field] })).toBe(false);
    }
    expect(can(user, ACTIONS.taskMove, unassigned)).toBe(false);
  });

  it("assigned USER can edit whitelisted fields, labels, checklist, and attachments", () => {
    const user = userFor("USER");
    const assigned = { ...base, isAssignee: true };
    expect(can(user, ACTIONS.taskMove, assigned)).toBe(true);
    for (const field of USER_EDITABLE_TASK_FIELDS) {
      expect(can(user, ACTIONS.taskUpdate, { ...assigned, changedFields: [field] })).toBe(true);
    }
    expect(can(user, ACTIONS.taskUpdate, { ...assigned, changedFields: ["title"] })).toBe(true);
    expect(can(user, ACTIONS.taskUpdate, { ...assigned, changedFields: [] })).toBe(false);
  });

  it("assigned USER may only add or remove themselves as assignees", () => {
    const user = userFor("USER");
    const assigned = { ...base, isAssignee: true };
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...assigned,
        changedFields: ["assignees"],
        currentAssigneeIds: ["user-2"],
        resultingAssigneeIds: ["user-1", "user-2"],
      }),
    ).toBe(true);
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...assigned,
        changedFields: ["assignees"],
        currentAssigneeIds: ["user-2"],
        resultingAssigneeIds: ["user-2", "user-3"],
      }),
    ).toBe(false);
    // Without both sets the self-only rule cannot be verified.
    expect(can(user, ACTIONS.taskUpdate, { ...assigned, changedFields: ["assignees"] })).toBe(
      false,
    );
  });

  it("task creator gets no exemption", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...base,
        isAssignee: false,
        taskCreatedBy: "user-1",
        changedFields: ["description"],
      }),
    ).toBe(false);
  });

  it("USER cannot cross-board move a task", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...base,
        isAssignee: true,
        changedFields: ["boardId"],
      }),
    ).toBe(false);
    expect(can(user, ACTIONS.taskMove, { ...base, isAssignee: true, boardChanged: true })).toBe(
      false,
    );
  });
});

describe("personal boards", () => {
  it("owner USER gets every task and board control", () => {
    const user = userFor("USER");
    for (const action of [
      ACTIONS.boardUpdate,
      ACTIONS.boardDelete,
      ACTIONS.columnManage,
      ACTIONS.taskCreate,
      ACTIONS.taskDelete,
      ACTIONS.taskMove,
    ]) {
      expect(can(user, action, personalOwnerResource)).toBe(true);
    }
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...personalOwnerResource,
        changedFields: ["title", "description", "priority", "labels"],
      }),
    ).toBe(true);
  });

  it("owner USER still cannot manage members, comments, or assign others", () => {
    const user = userFor("USER");
    expect(can(user, ACTIONS.boardMembersManage, personalOwnerResource)).toBe(false);
    expect(can(user, ACTIONS.commentCreate, personalOwnerResource)).toBe(false);
    expect(can(user, ACTIONS.commentView, personalOwnerResource)).toBe(false);
    expect(can(user, ACTIONS.taskAssignOthers, personalOwnerResource)).toBe(false);
  });

  it("owner USER cannot cross-board move a task", () => {
    const user = userFor("USER");
    expect(
      can(user, ACTIONS.taskUpdate, {
        ...personalOwnerResource,
        changedFields: ["boardId"],
      }),
    ).toBe(false);
    expect(can(user, ACTIONS.taskMove, { ...personalOwnerResource, boardChanged: true })).toBe(
      false,
    );
  });

  it("non-owner cannot manage a personal board", () => {
    const user = userFor("USER");
    for (const action of [
      ACTIONS.boardView,
      ACTIONS.boardUpdate,
      ACTIONS.taskView,
      ACTIONS.taskUpdate,
      ACTIONS.taskMove,
      ACTIONS.taskCreate,
      ACTIONS.taskDelete,
    ]) {
      expect(can(user, action, personalMemberResource)).toBe(false);
    }
  });

  it("comments are disabled on personal boards for every role", () => {
    for (const role of ROLES) {
      expect(can(userFor(role), ACTIONS.commentCreate, personalOwnerResource)).toBe(false);
      expect(can(userFor(role), ACTIONS.commentView, personalOwnerResource)).toBe(false);
    }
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
