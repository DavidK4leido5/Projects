import { describe, expect, it } from "vitest";
import type { Member, Task } from "@/types/task";
import {
  applyAssigneeQueue,
  applyChecklistToggle,
  applyChecklistToggles,
  applyMoveQueue,
  applyPendingMove,
  applyTaskOverlay,
  applyTaskOverlays,
  applyTaskPatch,
  nextAssigneeIds,
} from "./task-overlay";

const member = (id: string): Member => ({ id, name: id.toUpperCase() });

function makeTask(overrides: Partial<Task> = {}): Task {
  return {
    id: "task-1",
    boardId: "board-1",
    title: "Task",
    description: "Description",
    status: "todo",
    priority: "medium",
    taskType: "generic",
    assignees: [member("user-1")],
    labels: [],
    checklist: [
      { id: "item-1", label: "First", completed: false },
      { id: "item-2", label: "Second", completed: true },
    ],
    commentsCount: 0,
    attachmentsCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    activity: [],
    ...overrides,
  };
}

describe("applyTaskPatch", () => {
  it("merges only the fields that are defined", () => {
    const patched = applyTaskPatch(makeTask(), { title: "Renamed", priority: "urgent" });
    expect(patched.title).toBe("Renamed");
    expect(patched.priority).toBe("urgent");
    expect(patched.description).toBe("Description");
    expect(patched.status).toBe("todo");
  });

  it("clears optional fields with null", () => {
    const task = makeTask({ dueDate: "2026-02-01", pullRequestUrl: "https://example.com/pr" });
    const patched = applyTaskPatch(task, { dueDate: null, pullRequestUrl: null });
    expect(patched.dueDate).toBeUndefined();
    expect(patched.pullRequestUrl).toBeUndefined();
  });

  it("returns the original task when there is no patch", () => {
    const task = makeTask();
    expect(applyTaskPatch(task, null)).toBe(task);
    expect(applyTaskPatch(task, undefined)).toBe(task);
  });

  it("keeps the original object when no fields changed", () => {
    const task = makeTask();
    expect(applyTaskPatch(task, {})).not.toBe(task);
    expect(applyTaskPatch(task, {})).toEqual(task);
  });
});

describe("applyPendingMove", () => {
  const tasks = [
    makeTask({ id: "a", status: "todo" }),
    makeTask({ id: "b", status: "todo" }),
    makeTask({ id: "c", status: "done" }),
  ];

  it("moves a task to the requested column and index", () => {
    const moved = applyPendingMove(tasks, { taskId: "a", status: "done", index: 0 });
    expect(moved.map((task) => task.id)).toEqual(["b", "a", "c"]);
    expect(moved.find((task) => task.id === "a")?.status).toBe("done");
  });

  it("ignores same-status moves and unknown tasks", () => {
    expect(applyPendingMove(tasks, null)).toBe(tasks);
    expect(applyPendingMove(tasks, { taskId: "a", status: "todo", index: 1 })).toBe(tasks);
    expect(applyPendingMove(tasks, { taskId: "missing", status: "done", index: 0 })).toBe(tasks);
  });

  it("appends when the index is past the column end", () => {
    const moved = applyPendingMove(tasks, { taskId: "a", status: "in_review", index: 99 });
    expect(moved[moved.length - 1]?.id).toBe("a");
  });

  it("folds the queue so the newest move per task wins", () => {
    const moved = applyMoveQueue(tasks, [
      { taskId: "a", status: "in_progress", index: 0 },
      { taskId: "a", status: "done", index: 1 },
      { taskId: "b", status: "in_review", index: 0 },
    ]);
    expect(moved.find((task) => task.id === "a")?.status).toBe("done");
    expect(moved.find((task) => task.id === "b")?.status).toBe("in_review");
    expect(applyMoveQueue(tasks, [])).toBe(tasks);
  });
});

describe("applyAssigneeQueue", () => {
  const members = [member("user-1"), member("user-2"), member("user-3")];

  it("resolves the desired assignee set from the directory", () => {
    const task = makeTask({ assignees: [] });
    const next = applyAssigneeQueue(task, { userIds: ["user-2", "user-3"] }, members);
    expect(next.assignees.map((item) => item.id)).toEqual(["user-2", "user-3"]);
  });

  it("drops unknown ids and duplicates", () => {
    const task = makeTask({ assignees: [] });
    const next = applyAssigneeQueue(task, { userIds: ["user-2", "ghost", "user-2"] }, members);
    expect(next.assignees.map((item) => item.id)).toEqual(["user-2"]);
  });

  it("keeps the existing task object when the set is unchanged", () => {
    const task = makeTask({ assignees: [member("user-1")] });
    expect(applyAssigneeQueue(task, { userIds: ["user-1"] }, members)).toBe(task);
    expect(applyAssigneeQueue(task, undefined, members)).toBe(task);
  });

  it("computes the next id set for a picker click", () => {
    const task = makeTask({ assignees: [member("user-1")] });
    expect(nextAssigneeIds(task, "user-2")).toEqual(["user-1", "user-2"]);
    expect(nextAssigneeIds(task, "user-1")).toEqual([]);
  });
});

describe("applyChecklistToggle", () => {
  it("flips the toggled item only", () => {
    const next = applyChecklistToggle(makeTask(), {
      itemId: "item-1",
      taskId: "task-1",
      completed: true,
    });
    expect(next.checklist.map((item) => item.completed)).toEqual([true, true]);
  });

  it("ignores toggles for another task or an unknown item", () => {
    const task = makeTask();
    expect(applyChecklistToggle(task, { itemId: "item-1", taskId: "other", completed: true })).toBe(
      task,
    );
    expect(
      applyChecklistToggle(task, { itemId: "missing", taskId: "task-1", completed: true }),
    ).toBe(task);
    expect(applyChecklistToggle(task, undefined)).toBe(task);
  });

  it("applies a map of toggles", () => {
    const next = applyChecklistToggles(makeTask(), {
      "item-1": { itemId: "item-1", taskId: "task-1", completed: true },
      "item-2": { itemId: "item-2", taskId: "task-1", completed: false },
    });
    expect(next.checklist.map((item) => item.completed)).toEqual([true, false]);
  });
});

describe("task overlays", () => {
  it("combines patch, checklist, and assignee overlays", () => {
    const task = makeTask({ assignees: [] });
    const next = applyTaskOverlay(
      task,
      {
        patch: { title: "Overlaid", priority: "urgent" },
        checklistToggles: {
          "item-1": { itemId: "item-1", taskId: "task-1", completed: true },
        },
        assigneeTarget: { userIds: ["user-2"] },
      },
      [member("user-2")],
    );
    expect(next.title).toBe("Overlaid");
    expect(next.priority).toBe("urgent");
    expect(next.checklist[0].completed).toBe(true);
    expect(next.assignees.map((item) => item.id)).toEqual(["user-2"]);
  });

  it("applies overlays and queued moves to a task list", () => {
    const tasks = [makeTask({ id: "a", status: "todo" }), makeTask({ id: "b", status: "todo" })];
    const result = applyTaskOverlays(
      tasks,
      {
        patches: { a: { title: "Patched" } },
        assigneeTargets: { b: { userIds: ["user-3"] } },
        moves: [{ taskId: "a", status: "done", index: 0 }],
      },
      [member("user-3")],
    );
    expect(result.find((task) => task.id === "a")?.title).toBe("Patched");
    expect(result.find((task) => task.id === "a")?.status).toBe("done");
    expect(result.find((task) => task.id === "b")?.assignees.map((item) => item.id)).toEqual([
      "user-3",
    ]);
  });

  it("returns the original list when there is nothing pending", () => {
    const tasks = [makeTask()];
    expect(applyTaskOverlays(tasks, {}, [])).toBe(tasks);
  });
});
