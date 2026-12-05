import { beforeEach, describe, expect, it } from "vitest";
import { createInitialAppState, useAppStore } from "@/stores/app-store";
import { queryClient } from "./query-client";
import { resetClientState } from "./reset-app-state";

beforeEach(() => {
  useAppStore.setState(createInitialAppState());
  queryClient.clear();
});

describe("resetClientState", () => {
  it("clears caches, queues, and the active user's drafts but keeps chrome", () => {
    const store = useAppStore.getState();
    store.setSidebarOpen(false);
    store.setLastBoardId("board-1");
    store.setBoardView("board-1", "list");
    store.setDraft("user-1", "task-1", "secret");
    store.setDraft("user-2", "task-2", "other");
    store.openComments("task-1");
    store.openCommandPalette("board");
    store.queueTaskMove({ taskId: "task-1", status: "done", index: 0 });
    store.queueTaskPatch("task-1", { title: "optimistic" });
    store.queueAssigneeTarget("task-1", ["user-2"]);

    queryClient.setQueryData(["workspace", "user-1"], { boards: [] });
    queryClient.setQueryData(["notifications", "user-1"], { pages: [] });
    expect(queryClient.getQueryData(["workspace", "user-1"])).toBeDefined();

    const epochBefore = useAppStore.getState().pending.epoch;
    resetClientState("logout", "user-1");

    const state = useAppStore.getState();
    expect(state.pending.epoch).toBe(epochBefore + 1);
    expect(state.pending.taskMoves).toEqual([]);
    expect(state.pending.taskPatches).toEqual({});
    expect(state.pending.assigneeQueue).toEqual({});
    expect(state.comments.openTaskId).toBeNull();
    expect(state.commandPalette.commandOpen).toBe(false);
    expect(state.comments.draftsByUser["user-1"]).toBeUndefined();
    expect(state.comments.draftsByUser["user-2"]).toEqual({ "task-2": "other" });
    expect(state.shell).toEqual({ sidebarOpen: false, lastBoardId: "board-1" });
    expect(state.boardPrefs.viewByBoard).toEqual({ "board-1": "list" });
    expect(queryClient.getQueryData(["workspace", "user-1"])).toBeUndefined();
    expect(queryClient.getQueryData(["notifications", "user-1"])).toBeUndefined();
  });

  it("clears the mutation cache", () => {
    queryClient.getMutationCache().build(queryClient, {
      mutationFn: async () => "ok",
    });
    expect(queryClient.getMutationCache().getAll()).toHaveLength(1);
    resetClientState("unauthorized", null);
    expect(queryClient.getMutationCache().getAll()).toHaveLength(0);
  });

  it("works without an active user id", () => {
    useAppStore.getState().setDraft("user-1", "task-1", "keep");
    resetClientState("unauthorized", null);
    expect(useAppStore.getState().comments.draftsByUser["user-1"]).toEqual({
      "task-1": "keep",
    });
  });
});
