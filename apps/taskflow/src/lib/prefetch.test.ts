import { describe, expect, it } from "vitest";
import { prefetchQueryKeys } from "./prefetch";
import { queryKeys } from "./query-keys";

describe("prefetchQueryKeys", () => {
  it("never speculatively warms board membership", () => {
    expect(prefetchQueryKeys({ route: "board", userId: "user-1", boardId: "board-1" })).toEqual([
      queryKeys.workspace("user-1"),
    ]);
    expect(
      prefetchQueryKeys({
        route: "task",
        userId: "user-1",
        boardId: "board-1",
        taskId: "task-1",
      }),
    ).toEqual([
      queryKeys.workspace("user-1"),
      queryKeys.thread("task-1", "user-1"),
      queryKeys.taskAttachments("task-1", "user-1"),
    ]);
  });
});
