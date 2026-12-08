import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

// The query-key module transitively imports the Supabase client, which needs
// browser env at import time. These tests only exercise pure cache helpers.
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("sonner", () => ({ toast: { error: vi.fn() } }));

import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import type { ApiTask } from "@/lib/api";
import type { WorkspaceData } from "@/lib/mappers";
import { queryKeys } from "@/lib/query-keys";
import type { Board } from "@/types/board";
import type { ChecklistItem, Task } from "@/types/task";
import {
  appendChecklistItem,
  applyBoardUpdate,
  applyTaskUpdate,
  beginOptimisticWorkspace,
  buildTempBoard,
  buildTempTask,
  createTempId,
  insertBoard,
  insertTask,
  isTempId,
  mapApiBoard,
  mapApiChecklistItem,
  mapApiTask,
  notifyMutationError,
  removeBoardById,
  removeChecklistItemById,
  removeTaskById,
  reorderChecklistItems,
  replaceBoardById,
  replaceChecklistItemById,
  replaceTaskById,
  restoreWorkspace,
  setTaskAssigneeIds,
  setTaskLabelIds,
  snapshotWorkspace,
  updateBoardById,
  updateChecklistItemById,
  updateTaskById,
  updateWorkspace,
} from "./optimistic";

/* ------------------------------------------------------------------ */
/* Fixtures                                                            */
/* ------------------------------------------------------------------ */

const USER = {
  id: "user-1",
  email: "user@example.com",
  name: "User One",
  role: "USER" as const,
  isActive: true,
};

const OTHER_USER = {
  id: "user-2",
  email: "other@example.com",
  name: "Other User",
  role: "USER" as const,
  isActive: true,
};

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    boardId: "board-1",
    title: "Task",
    status: "todo",
    priority: "medium",
    taskType: "generic",
    assignees: [],
    labels: [],
    checklist: [{ id: "item-1", label: "First", completed: false }],
    commentsCount: 0,
    attachmentsCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    activity: [],
    ...overrides,
  };
}

function makeBoard(overrides: Partial<Board> = {}): Board {
  return {
    id: "board-1",
    name: "Board",
    kind: "team",
    icon: "LayoutGrid",
    tint: "violet",
    pinned: false,
    archived: false,
    members: [USER],
    updatedAt: "2026-01-01T00:00:00.000Z",
    createdBy: USER.id,
    role: "USER",
    memberCount: 1,
    taskCounts: { backlog: 0, todo: 1, in_progress: 0, in_review: 0, done: 0 },
    progress: 0,
    ...overrides,
  };
}

function makeWorkspace(overrides: Partial<WorkspaceData> = {}): WorkspaceData {
  return {
    currentUser: USER,
    members: [USER, OTHER_USER],
    labels: [
      { id: "label-1", name: "Bug", color: "#f00" },
      { id: "label-2", name: "Feature", color: "#0f0" },
    ],
    boards: [makeBoard()],
    tasks: [makeTask()],
    ...overrides,
  };
}

function makeApiTask(overrides: Partial<ApiTask> = {}): ApiTask {
  return {
    id: "task-9",
    boardId: "board-1",
    title: "Server task",
    subtitle: "",
    description: "",
    status: "todo",
    priority: "medium",
    taskType: "generic",
    pullRequestUrl: null,
    dueAt: null,
    createdAt: "2026-01-02T00:00:00.000Z",
    updatedAt: "2026-01-02T00:00:00.000Z",
    checklist: [],
    labels: [],
    assignees: [],
    commentsCount: 0,
    attachmentsCount: 0,
    ...overrides,
  };
}

/* ------------------------------------------------------------------ */
/* Temporary ids                                                       */
/* ------------------------------------------------------------------ */

describe("temporary ids", () => {
  it("prefixes and dedupes optimistic ids", () => {
    const first = createTempId("task");
    const second = createTempId("task");
    expect(first).not.toBe(second);
    expect(isTempId(first)).toBe(true);
    expect(first.startsWith("temp-task-")).toBe(true);
    expect(isTempId("task-1")).toBe(false);
  });
});

describe("mutation error toasts", () => {
  it("shows the API message, falls back for unknown errors, and skips auth errors", () => {
    vi.mocked(toast.error).mockClear();

    notifyMutationError(new ApiError("Board name is taken", 409), "Could not create the board");
    expect(toast.error).toHaveBeenCalledWith("Board name is taken");

    notifyMutationError("not an error", "Could not create the board");
    expect(toast.error).toHaveBeenLastCalledWith("Could not create the board");

    notifyMutationError(new ApiError("expired", 401), "Could not create the board");
    notifyMutationError(new ApiError("forbidden", 403), "Could not create the board");
    expect(toast.error).toHaveBeenCalledTimes(2);
  });
});

/* ------------------------------------------------------------------ */
/* Cache primitives                                                    */
/* ------------------------------------------------------------------ */

describe("workspace cache primitives", () => {
  it("snapshots, applies, and restores cached workspace data", () => {
    const client = new QueryClient();
    const workspace = makeWorkspace();
    const key = queryKeys.workspace(USER.id);
    client.setQueryData(key, workspace);

    const snapshot = snapshotWorkspace(client);
    expect(snapshot).toHaveLength(1);

    updateWorkspace(client, (current) => insertTask(current, makeTask({ id: "task-2" })));
    expect(client.getQueryData<WorkspaceData>(key)?.tasks).toHaveLength(2);

    restoreWorkspace(client, snapshot);
    expect(client.getQueryData<WorkspaceData>(key)).toEqual(workspace);
  });

  it("applies to every cached user workspace and leaves other keys alone", () => {
    const client = new QueryClient();
    client.setQueryData(queryKeys.workspace(USER.id), makeWorkspace());
    client.setQueryData(queryKeys.workspace(OTHER_USER.id), makeWorkspace());
    client.setQueryData(["notifications", USER.id], ["untouched"]);

    const snapshot = beginOptimisticWorkspace(client, (workspace) =>
      insertBoard(workspace, makeBoard({ id: "board-2" })),
    );

    expect(client.getQueryData<WorkspaceData>(queryKeys.workspace(USER.id))?.boards).toHaveLength(
      2,
    );
    expect(
      client.getQueryData<WorkspaceData>(queryKeys.workspace(OTHER_USER.id))?.boards,
    ).toHaveLength(2);
    expect(client.getQueryData(["notifications", USER.id])).toEqual(["untouched"]);

    restoreWorkspace(client, snapshot);
    expect(client.getQueryData<WorkspaceData>(queryKeys.workspace(USER.id))?.boards).toHaveLength(
      1,
    );
  });

  it("ignores missing caches when restoring", () => {
    const client = new QueryClient();
    expect(() => restoreWorkspace(client, undefined)).not.toThrow();
    expect(snapshotWorkspace(client)).toEqual([]);
  });
});

/* ------------------------------------------------------------------ */
/* Boards                                                              */
/* ------------------------------------------------------------------ */

describe("board reducers", () => {
  it("inserts and replaces a board row", () => {
    const workspace = makeWorkspace();
    const temp = buildTempBoard(workspace, {
      name: "New board",
      description: "Fresh",
      kind: "team",
      tint: "blue",
      icon: "Rocket",
    });

    expect(isTempId(temp.id)).toBe(true);
    expect(temp.members).toEqual([USER]);
    expect(temp.createdBy).toBe(USER.id);
    expect(temp.role).toBe("USER");
    expect(temp.taskCounts.todo).toBe(0);

    const inserted = insertBoard(workspace, temp);
    expect(inserted.boards.map((board) => board.id)).toEqual(["board-1", temp.id]);

    const server = mapApiBoard(
      {
        id: "board-9",
        name: "New board",
        description: "Fresh",
        kind: "team",
        tint: "blue",
        icon: "Rocket",
        pinned: false,
        archived: false,
        createdBy: USER.id,
        updatedAt: "2026-02-01T00:00:00.000Z",
        role: "ADMIN",
        memberCount: 3,
      },
      inserted,
    );
    const replaced = replaceBoardById(inserted, temp.id, server);
    expect(replaced.boards.map((board) => board.id)).toEqual(["board-1", "board-9"]);
    expect(replaced.boards[1]?.role).toBe("ADMIN");

    // A refetch already delivered the server row: update it instead of adding a copy.
    const refetched = makeWorkspace({ boards: [makeBoard(), makeBoard({ id: "board-9" })] });
    const deduped = replaceBoardById(refetched, "temp-missing", server);
    expect(deduped.boards).toHaveLength(2);
    expect(deduped.boards[1]?.role).toBe("ADMIN");
  });

  it("applies partial board updates including clearing the description", () => {
    const workspace = makeWorkspace({ boards: [makeBoard({ description: "Old" })] });
    const renamed = applyBoardUpdate(workspace, "board-1", { name: "Renamed", pinned: true });
    expect(renamed.boards[0]?.name).toBe("Renamed");
    expect(renamed.boards[0]?.pinned).toBe(true);

    const cleared = applyBoardUpdate(renamed, "board-1", { description: "" });
    expect(cleared.boards[0]?.description).toBeUndefined();

    const updated = updateBoardById(cleared, "board-1", (board) => ({ ...board, archived: true }));
    expect(updated.boards[0]?.archived).toBe(true);
    expect(updateBoardById(updated, "missing", (board) => board)).toBe(updated);
  });

  it("removes the board together with its tasks", () => {
    const workspace = makeWorkspace({
      tasks: [makeTask(), makeTask({ id: "task-2", boardId: "board-2" })],
      boards: [makeBoard(), makeBoard({ id: "board-2", name: "Second" })],
    });
    const removed = removeBoardById(workspace, "board-1");
    expect(removed.boards.map((board) => board.id)).toEqual(["board-2"]);
    expect(removed.tasks.map((task) => task.id)).toEqual(["task-2"]);
    expect(removed.boards[0]?.taskCounts.todo).toBe(1);
    expect(removeBoardById(removed, "missing")).toBe(removed);
  });
});

/* ------------------------------------------------------------------ */
/* Tasks                                                               */
/* ------------------------------------------------------------------ */

describe("task reducers", () => {
  it("inserts a task and refreshes the board stats", () => {
    const workspace = makeWorkspace({ tasks: [] });
    const task = makeTask({
      id: "task-2",
      status: "done",
      checklist: [
        { id: "a", label: "A", completed: true },
        { id: "b", label: "B", completed: false },
      ],
    });
    const inserted = insertTask(workspace, task);
    expect(inserted.tasks).toHaveLength(1);
    expect(inserted.boards[0]?.taskCounts.done).toBe(1);
    expect(inserted.boards[0]?.progress).toBe(50);
  });

  it("updates and removes a task", () => {
    const workspace = makeWorkspace();
    const updated = updateTaskById(workspace, "task-1", (task) => ({
      ...task,
      title: "Patched",
      status: "done",
    }));
    expect(updated.tasks[0]?.title).toBe("Patched");
    expect(updated.boards[0]?.taskCounts.done).toBe(1);

    const removed = removeTaskById(updated, "task-1");
    expect(removed.tasks).toHaveLength(0);
    expect(removed.boards[0]?.taskCounts.done).toBe(0);
    expect(removeTaskById(removed, "missing")).toBe(removed);
    expect(updateTaskById(removed, "missing", (task) => task)).toBe(removed);
  });

  it("swaps a temporary task for the server row at the same index", () => {
    const workspace = makeWorkspace({
      tasks: [makeTask(), makeTask({ id: "temp-task-1", title: "Pending" })],
    });
    const server = makeTask({ id: "task-9", title: "Confirmed" });
    const replaced = replaceTaskById(workspace, "temp-task-1", server);
    expect(replaced.tasks.map((task) => task.id)).toEqual(["task-1", "task-9"]);

    const appended = replaceTaskById(workspace, "temp-missing", server);
    expect(appended.tasks).toHaveLength(3);
    expect(appended.tasks[2]?.id).toBe("task-9");

    // A refetch already delivered the server row: update it instead of adding a copy.
    const refetched = makeWorkspace({
      tasks: [makeTask(), makeTask({ id: "task-9", title: "Stale server row" })],
    });
    const deduped = replaceTaskById(refetched, "temp-missing", server);
    expect(deduped.tasks).toHaveLength(2);
    expect(deduped.tasks[1]?.title).toBe("Confirmed");
  });

  it("applies the update-task request body", () => {
    const workspace = makeWorkspace();
    const updated = applyTaskUpdate(workspace, "task-1", {
      title: "Changed",
      subtitle: "",
      dueAt: "2026-03-04T12:00:00.000Z",
      pullRequestUrl: "https://example.com/pr",
      status: "in_review",
      priority: "urgent",
      taskType: "developer",
    });
    const task = updated.tasks[0];
    expect(task?.title).toBe("Changed");
    expect(task?.subtitle).toBeUndefined();
    expect(task?.dueDate).toBe("2026-03-04");
    expect(task?.pullRequestUrl).toBe("https://example.com/pr");
    expect(task?.status).toBe("in_review");
    expect(task?.priority).toBe("urgent");
    expect(task?.taskType).toBe("developer");

    const cleared = applyTaskUpdate(updated, "task-1", {
      dueAt: null,
      pullRequestUrl: null,
    });
    expect(cleared.tasks[0]?.dueDate).toBeUndefined();
    expect(cleared.tasks[0]?.pullRequestUrl).toBeUndefined();
  });
});

/* ------------------------------------------------------------------ */
/* Checklist                                                           */
/* ------------------------------------------------------------------ */

describe("checklist reducers", () => {
  it("appends, updates, and removes items", () => {
    const workspace = makeWorkspace();
    const item: ChecklistItem = { id: "item-2", label: "Second", completed: false };

    const appended = appendChecklistItem(workspace, "task-1", item);
    expect(appended.tasks[0]?.checklist.map((entry) => entry.id)).toEqual(["item-1", "item-2"]);

    const updated = updateChecklistItemById(appended, "item-2", (entry) => ({
      ...entry,
      completed: true,
      label: "Done",
    }));
    expect(updated.tasks[0]?.checklist[1]).toEqual({
      id: "item-2",
      label: "Done",
      completed: true,
    });

    const removed = removeChecklistItemById(updated, "item-1");
    expect(removed.tasks[0]?.checklist.map((entry) => entry.id)).toEqual(["item-2"]);
    expect(removeChecklistItemById(removed, "missing")).toBe(removed);
    expect(updateChecklistItemById(removed, "missing", (entry) => entry)).toBe(removed);
  });

  it("swaps a temporary checklist row for the server row", () => {
    const workspace = makeWorkspace({
      tasks: [makeTask({ checklist: [{ id: "temp-check-1", label: "New", completed: false }] })],
    });
    const replaced = replaceChecklistItemById(workspace, "task-1", "temp-check-1", {
      id: "item-9",
      label: "New",
      completed: false,
    });
    expect(replaced.tasks[0]?.checklist[0]?.id).toBe("item-9");
  });

  it("reorders known ids and keeps any item missing from the request", () => {
    const workspace = makeWorkspace({
      tasks: [
        makeTask({
          checklist: [
            { id: "a", label: "A", completed: false },
            { id: "b", label: "B", completed: false },
            { id: "c", label: "C", completed: false },
          ],
        }),
      ],
    });
    const reordered = reorderChecklistItems(workspace, "task-1", ["c", "missing", "a"]);
    expect(reordered.tasks[0]?.checklist.map((item) => item.id)).toEqual(["c", "a", "b"]);
  });
});

/* ------------------------------------------------------------------ */
/* Relations                                                           */
/* ------------------------------------------------------------------ */

describe("label and assignee reducers", () => {
  it("resolves label ids to workspace labels and drops unknown ids", () => {
    const workspace = makeWorkspace();
    const updated = setTaskLabelIds(workspace, "task-1", ["label-2", "missing"]);
    expect(updated.tasks[0]?.labels).toEqual([{ id: "label-2", name: "Feature", color: "#0f0" }]);
  });

  it("resolves assignee ids, dedupes, and falls back for unknown members", () => {
    const workspace = makeWorkspace();
    const updated = setTaskAssigneeIds(workspace, "task-1", ["user-2", "user-2", "ghost-user"]);
    expect(updated.tasks[0]?.assignees.map((member) => member.id)).toEqual([
      "user-2",
      "ghost-user",
    ]);
    expect(updated.tasks[0]?.assignees[1]?.name).toBe("Member");
  });
});

/* ------------------------------------------------------------------ */
/* Drafts and server mapping                                           */
/* ------------------------------------------------------------------ */

describe("temp task drafts", () => {
  it("builds a row with temp ids for the task and its checklist", () => {
    const workspace = makeWorkspace();
    const task = buildTempTask(workspace, {
      boardId: "board-1",
      title: "New task",
      subtitle: "Soon",
      status: "in_progress",
      priority: "high",
      taskType: "developer",
      pullRequestUrl: "https://example.com/pr",
      dueDate: "2026-02-03",
      labelIds: ["label-1"],
      assigneeIds: ["user-2"],
      checklistLabels: ["Step A", "Step B"],
    });

    expect(isTempId(task.id)).toBe(true);
    expect(task.boardId).toBe("board-1");
    expect(task.title).toBe("New task");
    expect(task.subtitle).toBe("Soon");
    expect(task.status).toBe("in_progress");
    expect(task.priority).toBe("high");
    expect(task.dueDate).toBe("2026-02-03");
    expect(task.labels.map((label) => label.id)).toEqual(["label-1"]);
    expect(task.assignees.map((member) => member.id)).toEqual(["user-2"]);
    expect(task.checklist.map((item) => item.label)).toEqual(["Step A", "Step B"]);
    expect(task.checklist.every((item) => isTempId(item.id))).toBe(true);
    expect(task.checklist.every((item) => !item.completed)).toBe(true);
  });
});

describe("server mapping", () => {
  it("composes a workspace task from an API task", () => {
    const workspace = makeWorkspace();
    const task = mapApiTask(
      makeApiTask({
        labels: [{ id: "label-1", name: "Bug", tone: "rose" }],
        assignees: [{ userId: USER.id, email: USER.email }],
        checklist: [
          {
            id: "item-9",
            taskId: "task-9",
            label: "Step",
            completed: true,
            position: 0,
            commitSha: null,
          },
        ],
        dueAt: "2026-02-03T00:00:00.000Z",
      }),
      workspace,
    );
    expect(task.id).toBe("task-9");
    expect(task.labels).toHaveLength(1);
    expect(task.assignees.map((member) => member.id)).toEqual([USER.id]);
    expect(task.checklist[0]?.id).toBe("item-9");
    expect(task.dueDate).toBe("2026-02-03");
  });

  it("maps checklist rows and empty commit shas", () => {
    expect(
      mapApiChecklistItem({ id: "item-9", label: "Step", completed: true, commitSha: null }),
    ).toEqual({ id: "item-9", label: "Step", completed: true, commitSha: undefined });
    expect(
      mapApiChecklistItem({ id: "item-9", label: "Step", completed: false, commitSha: "abc" }),
    ).toEqual({ id: "item-9", label: "Step", completed: false, commitSha: "abc" });
  });
});
