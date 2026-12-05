import { beforeEach, describe, expect, it } from "vitest";
import {
  capDraft,
  capDrafts,
  createInitialAppState,
  MAX_DRAFT_LENGTH,
  MAX_DRAFTS_PER_USER,
  mergePersistedState,
  migratePersistedState,
  parseLegacyCommentsDrafts,
  parseSidebarCookieValue,
  resolveLastBoardId,
  selectPersistedState,
  useAppStore,
} from "./app-store";

function resetStore(): void {
  useAppStore.setState(createInitialAppState());
}

beforeEach(() => {
  resetStore();
});

describe("persistence allowlist", () => {
  it("persists only shell, board prefs, and comments drafts", () => {
    const store = useAppStore.getState();
    store.setSidebarOpen(false);
    store.setLastBoardId("board-1");
    store.setBoardView("board-1", "list");
    store.setDraft("user-1", "task-1", "draft text");
    store.openComments("task-1");
    store.openCommandPalette("query");
    store.queueTaskPatch("task-1", { title: "optimistic" });
    store.queueTaskMove({ taskId: "task-1", status: "done", index: 0 });

    const persisted = selectPersistedState(useAppStore.getState());

    expect(Object.keys(persisted).sort()).toEqual(["boardPrefs", "comments", "shell"]);
    expect(persisted.shell).toEqual({ sidebarOpen: false, lastBoardId: "board-1" });
    expect(persisted.boardPrefs.viewByBoard).toEqual({ "board-1": "list" });
    expect(persisted.comments.draftsByUser).toEqual({ "user-1": { "task-1": "draft text" } });

    const serialized = JSON.parse(JSON.stringify(persisted)) as Record<string, unknown>;
    expect(serialized).not.toHaveProperty("pending");
    expect(serialized).not.toHaveProperty("commandPalette");
    expect((persisted.comments as Record<string, unknown>).openTaskId).toBeUndefined();
  });

  it("does not persist the commands palette or pending queues", () => {
    const store = useAppStore.getState();
    store.openCommandPalette();
    store.queueChecklistToggle({ itemId: "item-1", taskId: "task-1", completed: true });
    const persisted = selectPersistedState(useAppStore.getState());
    expect(JSON.stringify(persisted)).not.toContain("commandOpen");
    expect(JSON.stringify(persisted)).not.toContain("checklistToggles");
  });
});

describe("per-user drafts", () => {
  it("isolates drafts between users", () => {
    const store = useAppStore.getState();
    store.setDraft("user-1", "task-1", "mine");
    store.setDraft("user-2", "task-1", "theirs");

    expect(useAppStore.getState().comments.draftsByUser).toEqual({
      "user-1": { "task-1": "mine" },
      "user-2": { "task-1": "theirs" },
    });

    store.clearDraftsForUser("user-1");
    expect(useAppStore.getState().comments.draftsByUser["user-1"]).toBeUndefined();
    expect(useAppStore.getState().comments.draftsByUser["user-2"]).toEqual({ "task-1": "theirs" });
  });

  it("caps draft length and draft count", () => {
    expect(capDraft("x".repeat(MAX_DRAFT_LENGTH + 50))).toHaveLength(MAX_DRAFT_LENGTH);

    const many: Record<string, string> = {};
    for (let index = 0; index < MAX_DRAFTS_PER_USER + 5; index += 1) {
      many["task-" + index] = "draft";
    }
    const capped = capDrafts(many);
    expect(Object.keys(capped)).toHaveLength(MAX_DRAFTS_PER_USER);
    expect(capped["task-0"]).toBeUndefined();
    expect(capped["task-" + (MAX_DRAFTS_PER_USER + 4)]).toBe("draft");

    useAppStore.getState().setDraft("user-1", "task-1", "y".repeat(MAX_DRAFT_LENGTH + 1));
    const stored = useAppStore.getState().comments.draftsByUser["user-1"]["task-1"];
    expect(stored).toHaveLength(MAX_DRAFT_LENGTH);
  });

  it("clears a single draft without touching the others", () => {
    const store = useAppStore.getState();
    store.setDraft("user-1", "task-1", "a");
    store.setDraft("user-1", "task-2", "b");
    useAppStore.getState().clearDraft("user-1", "task-1");
    expect(useAppStore.getState().comments.draftsByUser["user-1"]).toEqual({ "task-2": "b" });
  });

  it("adopts legacy flat drafts for the first signed-in user", () => {
    useAppStore.setState((state) => ({
      comments: { ...state.comments, legacyDrafts: { "task-old": "legacy text" } },
    }));

    useAppStore.getState().adoptLegacyDrafts("user-1");

    expect(useAppStore.getState().comments.draftsByUser["user-1"]).toEqual({
      "task-old": "legacy text",
    });
    expect(useAppStore.getState().comments.legacyDrafts).toBeNull();
  });
});

describe("pending queues", () => {
  it("resets every queue and bumps the epoch", () => {
    const store = useAppStore.getState();
    store.queueTaskPatch("task-1", { title: "a" });
    store.queueTaskMove({ taskId: "task-1", status: "done", index: 0 });
    store.queueChecklistToggle({ itemId: "item-1", taskId: "task-1", completed: true });
    store.queueAssigneeTarget("task-1", ["user-2"]);
    const epoch = useAppStore.getState().pending.epoch;

    useAppStore.getState().resetPending();

    const pending = useAppStore.getState().pending;
    expect(pending.epoch).toBe(epoch + 1);
    expect(pending.taskPatches).toEqual({});
    expect(pending.taskMoves).toEqual([]);
    expect(pending.checklistToggles).toEqual({});
    expect(pending.assigneeQueue).toEqual({});
  });

  it("ignores settlements from a stale epoch", () => {
    const staleEpoch = useAppStore.getState().queueTaskPatch("task-1", { title: "old" });
    useAppStore.getState().resetPending();
    useAppStore.getState().queueTaskPatch("task-1", { title: "new" });

    useAppStore.getState().settleTaskPatch("task-1", staleEpoch);

    expect(useAppStore.getState().pending.taskPatches["task-1"]).toEqual({ title: "new" });
  });

  it("queues moves per task and shifts the processed one", () => {
    const epoch = useAppStore.getState().queueTaskMove({
      taskId: "task-1",
      status: "todo",
      index: 0,
    });
    useAppStore.getState().queueTaskMove({ taskId: "task-1", status: "done", index: 1 });
    expect(useAppStore.getState().pending.taskMoves).toHaveLength(2);

    useAppStore.getState().shiftTaskMove("task-1", epoch);

    expect(useAppStore.getState().pending.taskMoves).toEqual([
      { taskId: "task-1", status: "done", index: 1 },
    ]);
  });

  it("keeps the assignee queue serialized with one in-flight target per task", () => {
    const store = useAppStore.getState();
    store.queueAssigneeTarget("task-1", ["user-2"]);
    expect(useAppStore.getState().pending.assigneeQueue["task-1"]).toEqual({
      userIds: ["user-2"],
      inFlight: false,
    });

    useAppStore.getState().setAssigneeInFlight("task-1", true);
    useAppStore.getState().queueAssigneeTarget("task-1", ["user-3"]);
    expect(useAppStore.getState().pending.assigneeQueue["task-1"]).toEqual({
      userIds: ["user-3"],
      inFlight: true,
    });

    useAppStore.getState().setAssigneeInFlight("task-1", false);
    expect(useAppStore.getState().pending.assigneeQueue["task-1"].inFlight).toBe(false);
  });
});

describe("legacy migration", () => {
  it("parses the old comments-store payload", () => {
    expect(parseLegacyCommentsDrafts(null)).toBeNull();
    expect(parseLegacyCommentsDrafts("not json")).toBeNull();
    expect(
      parseLegacyCommentsDrafts(
        JSON.stringify({ state: { draftByTask: { "task-1": "<p>hi</p>" } }, version: 0 }),
      ),
    ).toEqual({ "task-1": "<p>hi</p>" });
  });

  it("migrates a version 0 flat draft map into legacy drafts", () => {
    const migrated = migratePersistedState({ draftByTask: { "task-1": "hi" } }, 0);
    expect(migrated.legacyDraftByTask).toEqual({ "task-1": "hi" });
    expect(migrated.comments.draftsByUser).toEqual({});
    expect(Object.keys(migrated)).toEqual(["shell", "boardPrefs", "comments", "legacyDraftByTask"]);
  });

  it("migrates the current shape without losing data", () => {
    const migrated = migratePersistedState(
      {
        shell: { sidebarOpen: false, lastBoardId: "board-1" },
        boardPrefs: { viewByBoard: { "board-1": "list" } },
        comments: { draftsByUser: { "user-1": { "task-1": "draft" } } },
      },
      1,
    );
    expect(migrated.shell).toEqual({ sidebarOpen: false, lastBoardId: "board-1" });
    expect(migrated.boardPrefs.viewByBoard).toEqual({ "board-1": "list" });
    expect(migrated.comments.draftsByUser).toEqual({ "user-1": { "task-1": "draft" } });
    expect(migrated.legacyDraftByTask).toBeUndefined();
  });

  it("merges persisted state without dropping actions", () => {
    const merged = mergePersistedState(
      {
        shell: { sidebarOpen: false, lastBoardId: "board-9" },
        boardPrefs: { viewByBoard: { "board-1": "board" } },
        comments: { draftsByUser: { "user-1": { "task-1": "x" } } },
        legacyDraftByTask: { "task-old": "y" },
      },
      useAppStore.getState(),
    );

    expect(merged.shell).toEqual({ sidebarOpen: false, lastBoardId: "board-9" });
    expect(merged.boardPrefs.viewByBoard).toEqual({ "board-1": "board" });
    expect(merged.comments.draftsByUser).toEqual({ "user-1": { "task-1": "x" } });
    expect(merged.comments.legacyDrafts).toEqual({ "task-old": "y" });
    expect(typeof merged.setSidebarOpen).toBe("function");
    expect(merged.pending.epoch).toBe(useAppStore.getState().pending.epoch);
  });

  it("parses the legacy sidebar cookie", () => {
    expect(parseSidebarCookieValue("true")).toBe(true);
    expect(parseSidebarCookieValue("false")).toBe(false);
    expect(parseSidebarCookieValue("garbage")).toBeNull();
    expect(parseSidebarCookieValue(null)).toBeNull();
  });
});

describe("pruning", () => {
  it("drops a last-board reference that no longer exists", () => {
    expect(resolveLastBoardId("board-1", ["board-1", "board-2"])).toBe("board-1");
    expect(resolveLastBoardId("board-9", ["board-1"])).toBeNull();
    expect(resolveLastBoardId(null, ["board-1"])).toBeNull();
  });

  it("prunes views for deleted boards, keeping live ones", () => {
    const store = useAppStore.getState();
    store.setBoardView("board-1", "list");
    store.setBoardView("board-2", "board");
    useAppStore.getState().pruneBoardViews(["board-1"]);
    expect(useAppStore.getState().boardPrefs.viewByBoard).toEqual({ "board-1": "list" });
  });
});
