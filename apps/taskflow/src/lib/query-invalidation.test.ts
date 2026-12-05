import type { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import {
  invalidateForEvent,
  invalidateForRealtimeChange,
  invalidationKeysForEvent,
  invalidationKeysForRealtimeChange,
  reconnectInvalidationKeys,
  semanticEventsForRealtimeChange,
} from "./query-invalidation";

function fakeClient() {
  return { invalidateQueries: vi.fn() } as unknown as QueryClient & {
    invalidateQueries: ReturnType<typeof vi.fn>;
  };
}

describe("semantic invalidation", () => {
  it("refreshes only the thread and workspace counts for comments", () => {
    expect(invalidationKeysForEvent({ type: "comment", taskId: "task-1" })).toEqual([
      ["thread", "task-1"],
      ["workspace"],
    ]);
  });

  it("refreshes board members and the workspace", () => {
    expect(invalidationKeysForEvent({ type: "boardMembers", boardId: "board-1" })).toEqual([
      ["board-members", "board-1"],
      ["workspace"],
    ]);
  });

  it("refreshes only notifications for notification changes", () => {
    expect(invalidationKeysForEvent({ type: "notifications" })).toEqual([["notifications"]]);
  });

  it("refreshes attachments, their thread, and the workspace", () => {
    expect(invalidationKeysForEvent({ type: "taskAttachments", taskId: "task-1" })).toEqual([
      ["task-attachments", "task-1"],
      ["thread", "task-1"],
      ["workspace"],
    ]);
  });

  it("does not invalidate unrelated families", () => {
    const keys = invalidationKeysForEvent({ type: "comment", taskId: "task-1" });
    expect(keys).not.toContainEqual(["notifications"]);
    expect(keys).not.toContainEqual(["board-members", "board-1"]);
    expect(keys).not.toContainEqual(["users", "user-1", {}]);
  });

  it("invalidates every family on reconnect", () => {
    expect(reconnectInvalidationKeys()).toEqual([
      ["workspace"],
      ["thread"],
      ["task-attachments"],
      ["board-members"],
      ["workspace-members"],
      ["users"],
      ["notifications"],
    ]);
  });

  it("calls invalidateQueries once per key", () => {
    const client = fakeClient();
    invalidateForEvent(client, { type: "comment", taskId: "task-1" });
    expect(client.invalidateQueries).toHaveBeenCalledTimes(2);
    expect(client.invalidateQueries).toHaveBeenNthCalledWith(1, { queryKey: ["thread", "task-1"] });
    expect(client.invalidateQueries).toHaveBeenNthCalledWith(2, { queryKey: ["workspace"] });
  });
});

describe("realtime invalidation", () => {
  it("maps task-scoped tables to their thread", () => {
    expect(semanticEventsForRealtimeChange("comments", { task_id: "task-1" })).toEqual([
      { type: "comment", taskId: "task-1" },
    ]);
    expect(invalidationKeysForRealtimeChange("comments", { task_id: "task-1" })).toEqual([
      ["thread", "task-1"],
      ["workspace"],
    ]);
  });

  it("maps attachments to attachments + thread + workspace", () => {
    expect(invalidationKeysForRealtimeChange("attachments", { task_id: "task-1" })).toEqual([
      ["task-attachments", "task-1"],
      ["thread", "task-1"],
      ["workspace"],
    ]);
  });

  it("maps board membership rows", () => {
    expect(invalidationKeysForRealtimeChange("board_members", { board_id: "board-1" })).toEqual([
      ["board-members", "board-1"],
      ["workspace"],
    ]);
  });

  it("maps notification rows to notifications only", () => {
    expect(invalidationKeysForRealtimeChange("notifications")).toEqual([["notifications"]]);
  });

  it("falls back to the workspace for unscoped events", () => {
    expect(invalidationKeysForRealtimeChange("comments", null)).toEqual([["workspace"]]);
    expect(invalidationKeysForRealtimeChange("unknown_table")).toEqual([["workspace"]]);
  });

  it("applies realtime changes through the client", () => {
    const client = fakeClient();
    invalidateForRealtimeChange(client, "board_members", { board_id: "board-1" });
    expect(client.invalidateQueries).toHaveBeenCalledTimes(2);
  });
});
