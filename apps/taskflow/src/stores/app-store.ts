import { create, type StoreApi } from "zustand";
import { createJSONStorage, persist, type StateStorage } from "zustand/middleware";
import type { BoardView } from "@/components/kanban/types";
import { DEFAULT_COMMENT_FILTERS, type CommentFilters } from "@/lib/collab-utils";
import type {
  PendingAssigneeTarget,
  PendingChecklistToggle,
  PendingTaskMove,
  TaskOverlaySources,
  TaskPatch,
} from "@/lib/task-overlay";

/**
 * Single client-state store. Slices:
 * - shell: durable chrome preferences (persisted)
 * - commandPalette: command menu state (memory only)
 * - boardPrefs: per-board view fallback when the URL has no explicit view (persisted)
 * - comments: comments drawer UI + per-user drafts (drafts persisted)
 * - pending: optimistic queues/epoch for in-flight mutations (never persisted)
 *
 * Server data never lives here; TanStack Query owns it.
 */

export const APP_STORE_STORAGE_KEY = "taskflow-app-state";
export const LEGACY_COMMENTS_STORAGE_KEY = "taskflow-comments-ui";
export const SIDEBAR_COOKIE_NAME = "sidebar_state";
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7;

export const PERSIST_VERSION = 1;
export const MAX_DRAFT_LENGTH = 20_000;
export const MAX_DRAFTS_PER_USER = 100;
const STORAGE_DEBOUNCE_MS = 250;

export interface ShellState {
  sidebarOpen: boolean;
  lastBoardId: string | null;
}

export interface CommandPaletteState {
  commandOpen: boolean;
  commandQuery: string;
}

export interface BoardPrefsState {
  viewByBoard: Record<string, BoardView>;
}

export interface ReplyTarget {
  commentId: string;
  name: string;
}

export interface CommentsState {
  openTaskId: string | null;
  replyTo: ReplyTarget | null;
  filters: CommentFilters;
  search: string;
  collapsedDateKeys: string[];
  newMessagesCount: number;
  /** Drafts are keyed by userId so signing out or switching users never leaks text. */
  draftsByUser: Record<string, Record<string, string>>;
  /** Drafts imported from the pre-migration comments store before a user is known. */
  legacyDrafts: Record<string, string> | null;
}

export interface PendingAssigneeQueueEntry extends PendingAssigneeTarget {
  inFlight: boolean;
}

export interface PendingState {
  /** Bumped on every auth/reset so stale settlements cannot clear new work. */
  epoch: number;
  taskPatches: Record<string, TaskPatch>;
  taskMoves: PendingTaskMove[];
  checklistToggles: Record<string, PendingChecklistToggle>;
  assigneeQueue: Record<string, PendingAssigneeQueueEntry>;
}

export interface AppStateData {
  shell: ShellState;
  commandPalette: CommandPaletteState;
  boardPrefs: BoardPrefsState;
  comments: CommentsState;
  pending: PendingState;
}

export interface AppStoreActions {
  setSidebarOpen(open: boolean): void;
  toggleSidebar(): void;
  setLastBoardId(boardId: string | null): void;
  pruneLastBoardId(validBoardIds: Iterable<string>): void;

  openCommandPalette(query?: string): void;
  closeCommandPalette(): void;
  toggleCommandPalette(): void;
  setCommandQuery(query: string): void;

  setBoardView(boardId: string, view: BoardView): void;
  clearBoardView(boardId: string): void;
  pruneBoardViews(validBoardIds: Iterable<string>): void;

  openComments(taskId: string): void;
  closeComments(): void;
  setReplyTo(commentId: string, name: string): void;
  clearReply(): void;
  setCommentFilter(key: keyof CommentFilters, value?: boolean): void;
  resetCommentFilters(): void;
  setCommentSearch(search: string): void;
  toggleCollapsedDate(dateKey: string): void;
  setNewMessagesCount(count: number): void;

  setDraft(userId: string, taskId: string, value: string): void;
  clearDraft(userId: string, taskId: string): void;
  clearDraftsForUser(userId: string): void;
  adoptLegacyDrafts(userId: string): void;

  queueTaskPatch(taskId: string, patch: TaskPatch): number;
  settleTaskPatch(taskId: string, epoch: number): void;
  queueTaskMove(move: PendingTaskMove): number;
  shiftTaskMove(taskId: string, epoch: number): void;
  queueChecklistToggle(toggle: PendingChecklistToggle): number;
  settleChecklistToggle(itemId: string, epoch: number): void;
  queueAssigneeTarget(taskId: string, userIds: string[]): void;
  setAssigneeInFlight(taskId: string, inFlight: boolean): void;
  settleAssigneeTarget(taskId: string, epoch: number): void;
  resetPending(): void;
}

export type AppStoreState = AppStateData & AppStoreActions;

export function createInitialAppState(): AppStateData {
  return {
    shell: { sidebarOpen: readSidebarCookie() ?? true, lastBoardId: null },
    commandPalette: { commandOpen: false, commandQuery: "" },
    boardPrefs: { viewByBoard: {} },
    comments: {
      openTaskId: null,
      replyTo: null,
      filters: { ...DEFAULT_COMMENT_FILTERS },
      search: "",
      collapsedDateKeys: [],
      newMessagesCount: 0,
      draftsByUser: {},
      legacyDrafts: null,
    },
    pending: {
      epoch: 0,
      taskPatches: {},
      taskMoves: [],
      checklistToggles: {},
      assigneeQueue: {},
    },
  };
}

/* ------------------------------------------------------------------ */
/* Persistence helpers                                                 */
/* ------------------------------------------------------------------ */

export interface PersistedAppState {
  shell: ShellState;
  boardPrefs: BoardPrefsState;
  comments: { draftsByUser: Record<string, Record<string, string>> };
  /** Migration-only: drafts from the pre-v1 flat shape, adopted after sign-in. */
  legacyDraftByTask?: Record<string, string>;
}

/** Allowlist: shell, board prefs, and comments drafts. Nothing else is stored. */
export function selectPersistedState(state: AppStateData): PersistedAppState {
  return {
    shell: state.shell,
    boardPrefs: state.boardPrefs,
    comments: { draftsByUser: state.comments.draftsByUser },
  };
}

export function parseSidebarCookieValue(value: string | null | undefined): boolean | null {
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function readSidebarCookie(): boolean | null {
  if (typeof document === "undefined") return null;
  for (const part of document.cookie.split(";")) {
    const index = part.indexOf("=");
    if (index === -1) continue;
    if (part.slice(0, index).trim() === SIDEBAR_COOKIE_NAME) {
      return parseSidebarCookieValue(part.slice(index + 1).trim());
    }
  }
  return null;
}

function writeSidebarCookie(open: boolean): void {
  if (typeof document === "undefined") return;
  document.cookie = `${SIDEBAR_COOKIE_NAME}=${open}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return isPlainObject(value) && Object.values(value).every((item) => typeof item === "string");
}

function isDraftsByUser(value: unknown): value is Record<string, Record<string, string>> {
  return isPlainObject(value) && Object.values(value).every(isStringRecord);
}

/** Draft text cap. Comments are HTML, so this is characters, not bytes. */
export function capDraft(value: string): string {
  return value.length <= MAX_DRAFT_LENGTH ? value : value.slice(0, MAX_DRAFT_LENGTH);
}

/** Keep only the most recently written drafts for a user. */
export function capDrafts(drafts: Record<string, string>): Record<string, string> {
  const entries = Object.entries(drafts);
  if (entries.length <= MAX_DRAFTS_PER_USER) return drafts;
  return Object.fromEntries(entries.slice(entries.length - MAX_DRAFTS_PER_USER));
}

export function resolveLastBoardId(
  lastBoardId: string | null,
  validBoardIds: Iterable<string>,
): string | null {
  if (!lastBoardId) return null;
  for (const boardId of validBoardIds) if (boardId === lastBoardId) return lastBoardId;
  return null;
}

export function migratePersistedState(persistedState: unknown, version: number): PersistedAppState {
  const fallback = selectPersistedState(createInitialAppState());
  if (!isPlainObject(persistedState)) return fallback;

  const persisted = persistedState as Record<string, unknown>;
  const shellRecord = isPlainObject(persisted.shell) ? persisted.shell : {};
  const shell: ShellState = {
    sidebarOpen:
      typeof shellRecord.sidebarOpen === "boolean"
        ? shellRecord.sidebarOpen
        : (readSidebarCookie() ?? fallback.shell.sidebarOpen),
    lastBoardId: typeof shellRecord.lastBoardId === "string" ? shellRecord.lastBoardId : null,
  };

  const prefsRecord = isPlainObject(persisted.boardPrefs) ? persisted.boardPrefs : {};
  const boardPrefs: BoardPrefsState = {
    viewByBoard: isPlainObject(prefsRecord.viewByBoard)
      ? (prefsRecord.viewByBoard as Record<string, BoardView>)
      : {},
  };

  const commentsRecord = isPlainObject(persisted.comments) ? persisted.comments : {};
  const draftsByUser = isDraftsByUser(commentsRecord.draftsByUser)
    ? commentsRecord.draftsByUser
    : {};

  // Version 0 was the flat comments-store shape: { draftByTask }.
  const legacyDraftByTask =
    version < PERSIST_VERSION && isStringRecord(persisted.draftByTask)
      ? persisted.draftByTask
      : undefined;

  return {
    shell,
    boardPrefs,
    comments: { draftsByUser },
    ...(legacyDraftByTask ? { legacyDraftByTask } : {}),
  };
}

export function mergePersistedState(
  persistedState: unknown,
  currentState: AppStoreState,
): AppStoreState {
  if (!isPlainObject(persistedState)) return currentState;
  const persisted = persistedState as Partial<PersistedAppState>;

  const shellRecord: Record<string, unknown> = isPlainObject(persisted.shell)
    ? persisted.shell
    : {};
  const shell: ShellState = {
    sidebarOpen:
      typeof shellRecord.sidebarOpen === "boolean"
        ? shellRecord.sidebarOpen
        : currentState.shell.sidebarOpen,
    lastBoardId: typeof shellRecord.lastBoardId === "string" ? shellRecord.lastBoardId : null,
  };

  const draftsByUser = isDraftsByUser(persisted.comments?.draftsByUser)
    ? persisted.comments.draftsByUser
    : {};
  const legacyDrafts = isStringRecord(persisted.legacyDraftByTask)
    ? persisted.legacyDraftByTask
    : currentState.comments.legacyDrafts;

  return {
    ...currentState,
    shell,
    boardPrefs: {
      viewByBoard: isPlainObject(persisted.boardPrefs?.viewByBoard)
        ? persisted.boardPrefs.viewByBoard
        : currentState.boardPrefs.viewByBoard,
    },
    comments: { ...currentState.comments, draftsByUser, legacyDrafts: legacyDrafts ?? null },
  };
}

/** Parse the old comments-store persisted payload: { state: { draftByTask } }. */
export function parseLegacyCommentsDrafts(raw: string | null): Record<string, string> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!isPlainObject(parsed)) return null;
    const state = parsed.state;
    if (!isPlainObject(state)) return null;
    return isStringRecord(state.draftByTask) ? state.draftByTask : null;
  } catch {
    return null;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function resolveBrowserStorage(): StorageLike | undefined {
  if (typeof window === "undefined") return undefined;
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

interface DebouncedStateStorage extends StateStorage {
  flush(): void;
}

/** Coalesces persistence writes so typing a comment cannot thrash localStorage. */
export function createDebouncedStorage(
  storage: StorageLike | undefined,
  delayMs = STORAGE_DEBOUNCE_MS,
): DebouncedStateStorage {
  let timer: ReturnType<typeof setTimeout> | null = null;
  let queued: { name: string; value: string } | null = null;

  function flush(): void {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
    if (!queued) return;
    const { name, value } = queued;
    queued = null;
    storage?.setItem(name, value);
  }

  return {
    getItem: (name) => storage?.getItem(name) ?? null,
    setItem: (name, value) => {
      queued = { name, value };
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(flush, delayMs);
    },
    removeItem: (name) => {
      queued = null;
      if (timer !== null) {
        clearTimeout(timer);
        timer = null;
      }
      storage?.removeItem(name);
    },
    flush,
  };
}

/* ------------------------------------------------------------------ */
/* Actions                                                             */
/* ------------------------------------------------------------------ */

function createAppActions(
  set: StoreApi<AppStoreState>["setState"],
  get: StoreApi<AppStoreState>["getState"],
): AppStoreActions {
  function mutateComments(updater: (comments: CommentsState) => CommentsState): void {
    set((state) => ({ comments: updater(state.comments) }));
  }

  function mutatePending(updater: (pending: PendingState) => PendingState): void {
    set((state) => ({ pending: updater(state.pending) }));
  }

  return {
    setSidebarOpen(open) {
      writeSidebarCookie(open);
      set((state) => ({ shell: { ...state.shell, sidebarOpen: open } }));
    },
    toggleSidebar() {
      get().setSidebarOpen(!get().shell.sidebarOpen);
    },
    setLastBoardId(boardId) {
      set((state) => ({ shell: { ...state.shell, lastBoardId: boardId } }));
    },
    pruneLastBoardId(validBoardIds) {
      const { lastBoardId } = get().shell;
      const next = resolveLastBoardId(lastBoardId, validBoardIds);
      if (next !== lastBoardId) set((state) => ({ shell: { ...state.shell, lastBoardId: next } }));
    },

    openCommandPalette(query) {
      set((state) => ({
        commandPalette: {
          commandOpen: true,
          commandQuery: query ?? state.commandPalette.commandQuery,
        },
      }));
    },
    closeCommandPalette() {
      set((state) => ({ commandPalette: { ...state.commandPalette, commandOpen: false } }));
    },
    toggleCommandPalette() {
      set((state) => ({
        commandPalette: {
          ...state.commandPalette,
          commandOpen: !state.commandPalette.commandOpen,
        },
      }));
    },
    setCommandQuery(query) {
      set((state) => ({ commandPalette: { ...state.commandPalette, commandQuery: query } }));
    },

    setBoardView(boardId, view) {
      set((state) => ({
        boardPrefs: { viewByBoard: { ...state.boardPrefs.viewByBoard, [boardId]: view } },
      }));
    },
    clearBoardView(boardId) {
      const { viewByBoard } = get().boardPrefs;
      if (!(boardId in viewByBoard)) return;
      const next = { ...viewByBoard };
      delete next[boardId];
      set({ boardPrefs: { viewByBoard: next } });
    },
    pruneBoardViews(validBoardIds) {
      const valid = new Set(validBoardIds);
      const current = get().boardPrefs.viewByBoard;
      const viewByBoard = Object.fromEntries(
        Object.entries(current).filter(([boardId]) => valid.has(boardId)),
      );
      if (Object.keys(viewByBoard).length !== Object.keys(current).length) {
        set({ boardPrefs: { viewByBoard } });
      }
    },

    openComments(taskId) {
      mutateComments((comments) => ({ ...comments, openTaskId: taskId, newMessagesCount: 0 }));
    },
    closeComments() {
      mutateComments((comments) => ({
        ...comments,
        openTaskId: null,
        replyTo: null,
        newMessagesCount: 0,
      }));
    },
    setReplyTo(commentId, name) {
      mutateComments((comments) => ({ ...comments, replyTo: { commentId, name } }));
    },
    clearReply() {
      mutateComments((comments) => (comments.replyTo ? { ...comments, replyTo: null } : comments));
    },
    setCommentFilter(key, value) {
      mutateComments((comments) => ({
        ...comments,
        filters: { ...comments.filters, [key]: value ?? !comments.filters[key] },
      }));
    },
    resetCommentFilters() {
      mutateComments((comments) => ({ ...comments, filters: { ...DEFAULT_COMMENT_FILTERS } }));
    },
    setCommentSearch(search) {
      mutateComments((comments) => ({ ...comments, search }));
    },
    toggleCollapsedDate(dateKey) {
      mutateComments((comments) => ({
        ...comments,
        collapsedDateKeys: comments.collapsedDateKeys.includes(dateKey)
          ? comments.collapsedDateKeys.filter((item) => item !== dateKey)
          : [...comments.collapsedDateKeys, dateKey],
      }));
    },
    setNewMessagesCount(count) {
      mutateComments((comments) => ({
        ...comments,
        newMessagesCount: Math.max(0, Math.trunc(count)),
      }));
    },

    setDraft(userId, taskId, value) {
      if (!userId) return;
      mutateComments((comments) => {
        const userDrafts = { ...(comments.draftsByUser[userId] ?? {}) };
        if (value.length === 0) {
          if (!(taskId in userDrafts)) return comments;
          delete userDrafts[taskId];
        } else {
          userDrafts[taskId] = capDraft(value);
        }
        return {
          ...comments,
          draftsByUser: { ...comments.draftsByUser, [userId]: capDrafts(userDrafts) },
        };
      });
    },
    clearDraft(userId, taskId) {
      if (!userId) return;
      const userDrafts = get().comments.draftsByUser[userId];
      if (!userDrafts || !(taskId in userDrafts)) return;
      const next = { ...userDrafts };
      delete next[taskId];
      mutateComments((comments) => ({
        ...comments,
        draftsByUser: { ...comments.draftsByUser, [userId]: next },
      }));
    },
    clearDraftsForUser(userId) {
      if (!userId) return;
      const { draftsByUser } = get().comments;
      if (!(userId in draftsByUser)) return;
      const next = { ...draftsByUser };
      delete next[userId];
      mutateComments((comments) => ({ ...comments, draftsByUser: next }));
    },
    adoptLegacyDrafts(userId) {
      const { legacyDrafts, draftsByUser } = get().comments;
      if (!legacyDrafts || !userId) return;
      const drafts = { ...(draftsByUser[userId] ?? {}) };
      for (const [taskId, value] of Object.entries(legacyDrafts)) {
        if (!(taskId in drafts)) drafts[taskId] = capDraft(value);
      }
      mutateComments((comments) => ({
        ...comments,
        draftsByUser: { ...comments.draftsByUser, [userId]: capDrafts(drafts) },
        legacyDrafts: null,
      }));
    },

    queueTaskPatch(taskId, patch) {
      const epoch = get().pending.epoch;
      mutatePending((pending) => ({
        ...pending,
        taskPatches: {
          ...pending.taskPatches,
          [taskId]: { ...pending.taskPatches[taskId], ...patch },
        },
      }));
      return epoch;
    },
    settleTaskPatch(taskId, epoch) {
      if (get().pending.epoch !== epoch) return;
      mutatePending((pending) => {
        if (!(taskId in pending.taskPatches)) return pending;
        const taskPatches = { ...pending.taskPatches };
        delete taskPatches[taskId];
        return { ...pending, taskPatches };
      });
    },
    queueTaskMove(move) {
      const epoch = get().pending.epoch;
      mutatePending((pending) => ({ ...pending, taskMoves: [...pending.taskMoves, move] }));
      return epoch;
    },
    shiftTaskMove(taskId, epoch) {
      if (get().pending.epoch !== epoch) return;
      mutatePending((pending) => {
        const index = pending.taskMoves.findIndex((move) => move.taskId === taskId);
        if (index === -1) return pending;
        return {
          ...pending,
          taskMoves: [...pending.taskMoves.slice(0, index), ...pending.taskMoves.slice(index + 1)],
        };
      });
    },
    queueChecklistToggle(toggle) {
      const epoch = get().pending.epoch;
      mutatePending((pending) => ({
        ...pending,
        checklistToggles: { ...pending.checklistToggles, [toggle.itemId]: toggle },
      }));
      return epoch;
    },
    settleChecklistToggle(itemId, epoch) {
      if (get().pending.epoch !== epoch) return;
      mutatePending((pending) => {
        if (!(itemId in pending.checklistToggles)) return pending;
        const checklistToggles = { ...pending.checklistToggles };
        delete checklistToggles[itemId];
        return { ...pending, checklistToggles };
      });
    },
    queueAssigneeTarget(taskId, userIds) {
      mutatePending((pending) => ({
        ...pending,
        assigneeQueue: {
          ...pending.assigneeQueue,
          [taskId]: { userIds, inFlight: pending.assigneeQueue[taskId]?.inFlight ?? false },
        },
      }));
    },
    setAssigneeInFlight(taskId, inFlight) {
      mutatePending((pending) => {
        const entry = pending.assigneeQueue[taskId];
        if (!entry || entry.inFlight === inFlight) return pending;
        return {
          ...pending,
          assigneeQueue: { ...pending.assigneeQueue, [taskId]: { ...entry, inFlight } },
        };
      });
    },
    settleAssigneeTarget(taskId, epoch) {
      if (get().pending.epoch !== epoch) return;
      mutatePending((pending) => {
        if (!(taskId in pending.assigneeQueue)) return pending;
        const assigneeQueue = { ...pending.assigneeQueue };
        delete assigneeQueue[taskId];
        return { ...pending, assigneeQueue };
      });
    },
    resetPending() {
      set((state) => ({
        pending: {
          epoch: state.pending.epoch + 1,
          taskPatches: {},
          taskMoves: [],
          checklistToggles: {},
          assigneeQueue: {},
        },
      }));
    },
  };
}

/* ------------------------------------------------------------------ */
/* Store                                                               */
/* ------------------------------------------------------------------ */

let activePersistStorage: DebouncedStateStorage | undefined;

function resolvePersistStorage(): DebouncedStateStorage {
  activePersistStorage = createDebouncedStorage(resolveBrowserStorage());
  return activePersistStorage;
}

/** Flush pending debounced writes (page hide, tests). */
export function flushPersistedState(): void {
  activePersistStorage?.flush();
}

export const useAppStore = create<AppStoreState>()(
  persist((set, get) => ({ ...createInitialAppState(), ...createAppActions(set, get) }), {
    name: APP_STORE_STORAGE_KEY,
    version: PERSIST_VERSION,
    storage: createJSONStorage<PersistedAppState>(() => resolvePersistStorage()),
    partialize: (state) => selectPersistedState(state),
    migrate: (persistedState, version) => migratePersistedState(persistedState, version),
    merge: (persistedState, currentState) => mergePersistedState(persistedState, currentState),
  }),
);

/* ------------------------------------------------------------------ */
/* Selectors                                                           */
/* ------------------------------------------------------------------ */

export const selectSidebarOpen = (state: AppStoreState) => state.shell.sidebarOpen;
export const selectLastBoardId = (state: AppStoreState) => state.shell.lastBoardId;
export const selectCommandPalette = (state: AppStoreState) => state.commandPalette;
export const selectOpenTaskId = (state: AppStoreState) => state.comments.openTaskId;
export const selectPendingEpoch = (state: AppStoreState) => state.pending.epoch;
export const selectBoardView =
  (boardId: string) =>
  (state: AppStoreState): BoardView | null =>
    state.boardPrefs.viewByBoard[boardId] ?? null;
export const selectDraftsForUser = (userId: string | null) => (state: AppStoreState) =>
  (userId ? state.comments.draftsByUser[userId] : undefined) ?? EMPTY_DRAFTS;

/** Overlay inputs for the task hooks. */
export const selectTaskOverlaySources = (state: AppStoreState): TaskOverlaySources => ({
  patches: state.pending.taskPatches,
  checklistToggles: state.pending.checklistToggles,
  assigneeTargets: state.pending.assigneeQueue,
  moves: state.pending.taskMoves,
});

const EMPTY_DRAFTS: Record<string, string> = {};

/* ------------------------------------------------------------------ */
/* Boot-side effects                                                   */
/* ------------------------------------------------------------------ */

function importLegacyCommentsDrafts(): void {
  const storage = resolveBrowserStorage();
  if (!storage) return;
  const drafts = parseLegacyCommentsDrafts(storage.getItem(LEGACY_COMMENTS_STORAGE_KEY));
  if (drafts && Object.keys(drafts).length > 0) {
    useAppStore.setState((state) => ({
      comments: {
        ...state.comments,
        legacyDrafts: { ...(state.comments.legacyDrafts ?? {}), ...drafts },
      },
    }));
  }
  if (drafts) storage.removeItem(LEGACY_COMMENTS_STORAGE_KEY);
}

function listenForPersistedStateChanges(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("storage", (event) => {
    if (event.key !== APP_STORE_STORAGE_KEY) return;
    void useAppStore.persist.rehydrate();
  });
}

function flushPersistedStateOnHide(): void {
  if (typeof window === "undefined") return;
  window.addEventListener("pagehide", () => activePersistStorage?.flush());
}

importLegacyCommentsDrafts();
listenForPersistedStateChanges();
flushPersistedStateOnHide();
