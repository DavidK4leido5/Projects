import { afterEach, describe, expect, it, vi } from "vitest";
import { sortTasks } from "@/components/kanban/filters";
import type { Task } from "@/types/task";
import {
  daysUntil,
  dueTone,
  formatDateOnly,
  formatDueDate,
  formatFullDate,
  isDueToday,
  isOverdue,
  parseDateOnly,
} from "./task-utils";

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
    checklist: [],
    commentsCount: 0,
    attachmentsCount: 0,
    createdAt: "2026-01-01T00:00:00.000Z",
    activity: [],
    ...overrides,
  };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("date-only helpers", () => {
  it.each(["America/Los_Angeles", "Asia/Tokyo"])(
    "keep YYYY-MM-DD on the same local calendar day in %s",
    (timezone) => {
      vi.stubEnv("TZ", timezone);

      const parsed = parseDateOnly("2026-03-04");
      expect([
        parsed.getFullYear(),
        parsed.getMonth() + 1,
        parsed.getDate(),
        parsed.getHours(),
      ]).toEqual([2026, 3, 4, 0]);
      expect(formatDateOnly(parsed)).toBe("2026-03-04");
      expect(formatDateOnly(new Date(2026, 2, 4))).toBe("2026-03-04");
      expect(formatDueDate("2026-03-04")).toBe("Mar 4");
      expect(formatFullDate("2026-03-04")).toBe("Mar 4, 2026");
    },
  );

  it("formats timestamp inputs by their local calendar day", () => {
    const instant = new Date(2026, 2, 4, 23, 30);
    expect(formatFullDate(instant.toISOString())).toBe("Mar 4, 2026");
  });
});

describe("due date comparisons", () => {
  it.each(["America/Los_Angeles", "Asia/Tokyo"])(
    "treats a date-only due date as the local calendar day in %s",
    (timezone) => {
      vi.stubEnv("TZ", timezone);
      const task = makeTask({ dueDate: "2026-03-04" });

      const startOfDueDay = new Date(2026, 2, 4, 0, 10);
      expect(isDueToday(task, startOfDueDay)).toBe(true);
      expect(isOverdue(task, startOfDueDay)).toBe(false);
      expect(dueTone(task, startOfDueDay)).toBe("today");
      expect(daysUntil("2026-03-04", startOfDueDay)).toBe(0);

      const lateOnDueDay = new Date(2026, 2, 4, 23, 30);
      expect(isDueToday(task, lateOnDueDay)).toBe(true);
      expect(isOverdue(task, lateOnDueDay)).toBe(false);
      expect(dueTone(task, lateOnDueDay)).toBe("today");
      expect(daysUntil("2026-03-05", lateOnDueDay)).toBe(1);

      const nextDay = new Date(2026, 2, 5, 0, 5);
      expect(isDueToday(task, nextDay)).toBe(false);
      expect(isOverdue(task, nextDay)).toBe(true);
      expect(dueTone(task, nextDay)).toBe("overdue");
      expect(daysUntil("2026-03-04", nextDay)).toBe(-1);

      const priorDay = new Date(2026, 2, 3, 23, 55);
      expect(isDueToday(task, priorDay)).toBe(false);
      expect(isOverdue(task, priorDay)).toBe(false);
      expect(dueTone(task, priorDay)).toBe("normal");
      expect(daysUntil("2026-03-04", priorDay)).toBe(1);
    },
  );

  it("ignores done tasks and missing due dates", () => {
    const now = new Date(2026, 2, 5, 9, 0);
    const done = makeTask({ dueDate: "2026-03-04", status: "done" });

    expect(isOverdue(done, now)).toBe(false);
    expect(isDueToday(done, now)).toBe(false);
    expect(dueTone(done, now)).toBe("normal");
    expect(daysUntil(undefined, now)).toBeNull();
    expect(formatDueDate(undefined)).toBe("");
    expect(formatFullDate(undefined)).toBe("No date");
  });

  it("sorts due dates by calendar day with missing dates last", () => {
    const tasks = [
      makeTask({ id: "none" }),
      makeTask({ id: "later", dueDate: "2026-03-05" }),
      makeTask({ id: "earlier", dueDate: "2026-03-04" }),
    ];

    expect(sortTasks(tasks, "due").map((task) => task.id)).toEqual(["earlier", "later", "none"]);
  });
});
