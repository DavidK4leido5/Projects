import { beforeEach, describe, expect, it } from "vitest";
import {
  applyAssigneeQueue,
  applyTaskOverlays,
  nextAssigneeIds,
  type TaskOverlaySources,
} from "@/lib/task-overlay";
import { createInitialAppState, useAppStore } from "@/stores/app-store";
import type { Member, Task } from "@/types/task";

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
    assignees: [],
    labels: [],
    checklist: [
      { id: "item-1", label: "First", completed: false },
      { id: "item-2", label: "Second", completed: false },
    ],
    commentsCount: 0,
    attachmentsCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    activity: [],
    ...overrides,
  };
}

function overlaySources(): TaskOverlaySources {
  const { pending } = useAppStore.getState();
  return {
    patches: pending.taskPatches,
    checklistToggles: pending.checklistToggles,
    assigneeTargets: pending.assigneeQueue,
    moves: pending.taskMoves,
  };
}

function applied(tasks: Task[], members: Member[] = []): Task[] {
  return applyTaskOverlays(tasks, overlaySources(), members);
}

beforeEach(() => {
  useAppStore.setState(createInitialAppState());
});

describe("two quick status moves through the pending queue", () => {
  it("renders the latest queued move and keeps it until the workspace refetch", () => {
    const tasks = [makeTask({ id: "a", status: "todo" }), makeTask({ id: "b", status: "todo" })];
    const epoch = useAppStore
      .getState()
      .queueTaskMove({ taskId: "a", status: "in_progress", index: 0 });
    useAppStore.getState().queueTaskMove({ taskId: "a", status: "done", index: 1 });

    // Both moves are queued, the newest wins for rendering.
    expect(applied(tasks).find((task) => task.id === "a")?.status).toBe("done");

    // First request confirmed: drop only the confirmed move, the newer one still overlays.
    useAppStore.getState().shiftTaskMove("a", epoch);
    expect(applied(tasks).find((task) => task.id === "a")?.status).toBe("done");

    // Second request confirmed after the refetch settled the server row.
    const confirmed = tasks.map((task) =>
      task.id === "a" ? { ...task, status: "done" as const } : task,
    );
    useAppStore.getState().shiftTaskMove("a", epoch);
    expect(useAppStore.getState().pending.taskMoves).toHaveLength(0);
    expect(applied(confirmed).find((task) => task.id === "a")?.status).toBe("done");
  });

  it("coalesces moves per task without touching other tasks", () => {
    useAppStore.getState().queueTaskMove({ taskId: "a", status: "done", index: 0 });
    useAppStore.getState().queueTaskMove({ taskId: "b", status: "backlog", index: 0 });
    const tasks = [makeTask({ id: "a" }), makeTask({ id: "b", status: "todo" })];
    const result = applied(tasks);
    expect(result.find((task) => task.id === "a")?.status).toBe("done");
    expect(result.find((task) => task.id === "b")?.status).toBe("backlog");
  });

  it("ignores stale settlements after a reset (epoch fence)", () => {
    const staleEpoch = useAppStore
      .getState()
      .queueTaskMove({ taskId: "a", status: "done", index: 0 });
    useAppStore.getState().resetPending();
    useAppStore.getState().queueTaskMove({ taskId: "a", status: "in_review", index: 0 });

    useAppStore.getState().shiftTaskMove("a", staleEpoch);

    expect(useAppStore.getState().pending.taskMoves).toHaveLength(1);
    expect(applied([makeTask({ id: "a" })])[0]?.status).toBe("in_review");
  });
});

describe("assignee picker queue", () => {
  const members = [member("u1"), member("u2"), member("u3")];

  it("applies rapid toggles in order and only keeps the last desired set", () => {
    const task = makeTask({ assignees: [member("u1")] });

    const first = nextAssigneeIds(task, "u2");
    expect(first).toEqual(["u1", "u2"]);
    const afterFirst = applyAssigneeQueue(task, { userIds: first }, members);
    expect(afterFirst.assignees.map((item) => item.id)).toEqual(["u1", "u2"]);

    const second = nextAssigneeIds(afterFirst, "u1");
    expect(second).toEqual(["u2"]);
    useAppStore.getState().queueAssigneeTarget(task.id, first);
    useAppStore.getState().queueAssigneeTarget(task.id, second);

    const result = applied([task], members)[0];
    expect(result?.assignees.map((item) => item.id)).toEqual(["u2"]);
  });

  it("keeps one in-flight target per task while the queue settles", () => {
    const store = useAppStore.getState();
    store.queueAssigneeTarget("task-1", ["u2"]);
    store.setAssigneeInFlight("task-1", true);
    store.queueAssigneeTarget("task-1", ["u3"]);
    expect(useAppStore.getState().pending.assigneeQueue["task-1"]).toEqual({
      userIds: ["u3"],
      inFlight: true,
    });

    store.settleAssigneeTarget("task-1", useAppStore.getState().pending.epoch);
    expect(useAppStore.getState().pending.assigneeQueue["task-1"]).toBeUndefined();
  });
});

describe("patch, checklist, and move overlays compose", () => {
  it("renders patched fields, checklist toggles, assignees, and moves together", () => {
    const task = makeTask({ id: "a", assignees: [member("u1")] });
    useAppStore.getState().queueTaskPatch("a", {
      title: "Renamed",
      priority: "urgent",
      dueDate: "2026-02-01",
    });
    useAppStore.getState().queueChecklistToggle({
      itemId: "item-1",
      taskId: "a",
      completed: true,
    });
    useAppStore.getState().queueAssigneeTarget("a", ["u2"]);
    useAppStore.getState().queueTaskMove({ taskId: "a", status: "done", index: 0 });

    const result = applied([task], [member("u1"), member("u2")])[0];
    expect(result?.title).toBe("Renamed");
    expect(result?.priority).toBe("urgent");
    expect(result?.dueDate).toBe("2026-02-01");
    expect(result?.checklist[0]?.completed).toBe(true);
    expect(result?.checklist[1]?.completed).toBe(false);
    expect(result?.assignees.map((item) => item.id)).toEqual(["u2"]);
    expect(result?.status).toBe("done");
  });

  it("merges patch fields instead of replacing the pending patch", () => {
    useAppStore.getState().queueTaskPatch("a", { title: "One" });
    useAppStore.getState().queueTaskPatch("a", { priority: "high" });
    expect(useAppStore.getState().pending.taskPatches["a"]).toEqual({
      title: "One",
      priority: "high",
    });
  });

  it("drops the patch only when the matching epoch settles it", () => {
    const epoch = useAppStore.getState().queueTaskPatch("a", { title: "Optimistic" });
    useAppStore.getState().settleTaskPatch("a", epoch - 1);
    expect(useAppStore.getState().pending.taskPatches["a"]).toEqual({ title: "Optimistic" });
    useAppStore.getState().settleTaskPatch("a", epoch);
    expect(useAppStore.getState().pending.taskPatches["a"]).toBeUndefined();
  });
});
