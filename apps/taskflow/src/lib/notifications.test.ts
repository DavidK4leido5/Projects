import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NotificationRow } from "@/types/notification";

/**
 * Minimal PostgREST chain: every method records its arguments and returns the
 * same thenable builder, so the final await resolves to an empty page.
 */
const db = vi.hoisted(() => {
  const calls: Array<{ method: string; args: unknown[] }> = [];
  const builder: Record<string, unknown> = {};
  for (const method of ["select", "eq", "is", "contains", "overlaps", "order", "range"]) {
    builder[method] = (...args: unknown[]) => {
      calls.push({ method, args });
      return builder;
    };
  }
  builder.then = (resolve: (value: { data: unknown[]; error: null }) => unknown) =>
    resolve({ data: [], error: null });
  return { calls, builder };
});

vi.mock("@/lib/supabase", () => ({
  supabase: { schema: () => ({ from: () => db.builder }) },
}));

import {
  NOTIFICATION_PAGE_SIZE,
  fetchNotificationsPage,
  mapNotification,
  notificationHref,
} from "./notifications";

function row(overrides: Partial<NotificationRow> = {}): NotificationRow {
  return {
    id: "notification-1",
    user_id: "user-1",
    task_id: null,
    event_id: null,
    batch_id: "batch-1",
    board_id: "board-1",
    actor_id: "actor-1",
    kind: "board.member_added",
    kinds: ["board", "assigned"],
    title: "Website Refresh",
    body: "Ada Lovelace added you to Website Refresh",
    payload: {
      boardName: "Website Refresh",
      actorName: "Ada Lovelace",
      actorAvatarUrl: "https://cdn.example.com/ada.png",
      lines: ["Ada Lovelace added you to Website Refresh"],
      eventCount: 1,
      href: "/boards/board-1",
    },
    read_at: null,
    created_at: "2026-12-05T10:00:00.000Z",
    ...overrides,
  };
}

function taskRow(overrides: Partial<NotificationRow> = {}): NotificationRow {
  return row({
    task_id: "task-1",
    kind: "comment",
    kinds: ["comment"],
    title: "Fix login",
    body: "commented: hello",
    payload: {
      taskTitle: "Fix login",
      boardName: "Website Refresh",
      actorName: "Ada Lovelace",
      lines: ["commented: hello"],
    },
    ...overrides,
  });
}

describe("mapNotification", () => {
  it("maps a board-only invitation to a clickable board route", () => {
    const item = mapNotification(row());

    expect(item.taskId).toBeUndefined();
    expect(item.boardId).toBe("board-1");
    expect(item.href).toBe("/boards/board-1");
    expect(item.kind).toBe("board.member_added");
    expect(item.kinds).toEqual(["board", "assigned"]);
    expect(item.title).toBe("Website Refresh");
    expect(item.actorName).toBe("Ada Lovelace");
    expect(item.actorAvatarUrl).toBe("https://cdn.example.com/ada.png");
    expect(item.lines).toEqual(["Ada Lovelace added you to Website Refresh"]);
    expect(item.readAt).toBeUndefined();
    expect(notificationHref(item)).toBe("/boards/board-1");
  });

  it("derives the board route when the payload has no href", () => {
    const item = mapNotification(
      row({ payload: { boardName: "Website Refresh", actorName: "Ada Lovelace" } }),
    );

    expect(item.href).toBeUndefined();
    expect(item.lines).toEqual(["Ada Lovelace added you to Website Refresh"]);
    expect(notificationHref(item)).toBe("/boards/board-1");
  });

  it("keeps the board + task link for task notifications", () => {
    const item = mapNotification(taskRow());

    expect(item.href).toBeUndefined();
    expect(notificationHref(item)).toBe("/boards/board-1/tasks/task-1");
  });

  it("does not trust a payload task href after the task id is nulled", () => {
    const item = mapNotification(
      row({
        task_id: null,
        payload: { href: "/boards/board-1/tasks/deleted-task", boardName: "Website Refresh" },
      }),
    );

    expect(item.href).toBe("/boards/board-1/tasks/deleted-task");
    expect(notificationHref(item)).toBe("/boards/board-1");
  });

  it("falls back to the board when the task was deleted", () => {
    const item = mapNotification(taskRow());

    expect(
      notificationHref(item, {
        taskIds: new Set<string>(),
        boardIds: new Set(["board-1"]),
      }),
    ).toBe("/boards/board-1");
  });

  it("returns no link when the user no longer has access to the board", () => {
    const item = mapNotification(taskRow());

    expect(
      notificationHref(item, {
        taskIds: new Set(["task-1"]),
        boardIds: new Set<string>(),
      }),
    ).toBeNull();
  });

  it("rejects worker hrefs that leave the app", () => {
    for (const href of [
      "javascript:alert(1)",
      "//evil.example/boards/board-1",
      "/\\\\evil.example/boards/board-1",
      "https://evil.test",
    ]) {
      const item = mapNotification(row({ payload: { href } }));

      expect(item.href).toBeUndefined();
      expect(notificationHref(item)).toBe("/boards/board-1");
    }
  });

  it("returns no link when the row has neither board nor task", () => {
    const item = mapNotification(row({ board_id: null, task_id: null, payload: {} }));

    expect(notificationHref(item)).toBeNull();
  });

  it("links a boardless daily digest through its payload href", () => {
    const item = mapNotification(
      row({
        board_id: null,
        task_id: null,
        event_id: null,
        batch_id: null,
        kind: "daily.digest",
        kinds: ["update", "digest"],
        title: "Your daily digest",
        body: "3 tasks due soon",
        payload: { href: "/my-tasks", lines: ["3 tasks due soon"] },
      }),
    );
    const available = {
      taskIds: new Set<string>(),
      boardIds: new Set<string>(),
    };

    expect(item.boardId).toBeUndefined();
    expect(item.href).toBe("/my-tasks");
    expect(notificationHref(item)).toBe("/my-tasks");
    expect(notificationHref(item, available)).toBe("/my-tasks");
  });

  it("keeps an unsafe boardless payload href rejected", () => {
    const item = mapNotification(
      row({
        board_id: null,
        task_id: null,
        payload: { href: "https://evil.test/my-tasks" },
      }),
    );

    expect(item.href).toBeUndefined();
    expect(
      notificationHref(item, {
        taskIds: new Set<string>(),
        boardIds: new Set<string>(),
      }),
    ).toBeNull();
  });

  it("does not link a boardless invitation after its board was deleted", () => {
    const item = mapNotification(
      row({
        board_id: null,
        task_id: null,
        kind: "board.member_added",
        payload: { href: "/boards/deleted-board", lines: ["Welcome"] },
      }),
    );

    expect(item.href).toBe("/boards/deleted-board");
    expect(notificationHref(item)).toBe("/boards/deleted-board");
    expect(
      notificationHref(item, { taskIds: new Set<string>(), boardIds: new Set<string>() }),
    ).toBeNull();
  });
});

describe("fetchNotificationsPage", () => {
  beforeEach(() => {
    db.calls.length = 0;
  });

  it("includes board invitations through the assigned kinds filter", async () => {
    await fetchNotificationsPage("user-1", "assigned", 0);

    expect(db.calls).toContainEqual({ method: "eq", args: ["user_id", "user-1"] });
    expect(db.calls).toContainEqual({ method: "contains", args: ["kinds", ["assigned"]] });
    expect(db.calls).toContainEqual({ method: "range", args: [0, NOTIFICATION_PAGE_SIZE - 1] });
  });

  it("includes digest rows that carry the update kind in the updates filter", async () => {
    await fetchNotificationsPage("user-1", "updates", 0);

    expect(db.calls).toContainEqual({
      method: "overlaps",
      args: ["kinds", ["update", "checklist", "attachment"]],
    });
  });
});
