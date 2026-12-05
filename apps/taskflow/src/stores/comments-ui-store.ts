import type { CommentFilters } from "@/lib/collab-utils";
import { useAppStore, type AppStoreState, type ReplyTarget } from "./app-store";
import { useSessionStore } from "./session-store";

export type { ReplyTarget } from "./app-store";
export type CommentFilterKey = keyof CommentFilters;

/**
 * Compatibility surface for the comments components. The comments slice now
 * lives in the app store; this adapter keeps the old hook shape and, crucially,
 * scopes drafts to the active user instead of a single global draft map.
 *
 * New code should use the app store directly (selectors + actions).
 */
export interface CommentsUiState {
  openTaskId: string | null;
  replyTo: ReplyTarget | null;
  filters: CommentFilters;
  search: string;
  collapsedDateKeys: string[];
  newMessagesCount: number;
  draftByTask: Record<string, string>;

  open: (taskId: string) => void;
  close: () => void;
  setReplyTo: (commentId: string, name: string) => void;
  clearReply: () => void;
  setFilter: (key: CommentFilterKey, value?: boolean) => void;
  setSearch: (value: string) => void;
  toggleDate: (key: string) => void;
  setDraft: (taskId: string, value: string) => void;
  clearDraft: (taskId: string) => void;
  setNewMessagesCount: (count: number) => void;
}

const EMPTY_DRAFTS: Record<string, string> = {};

function activeUserId(): string | null {
  return useSessionStore.getState().userId;
}

/** Stable action identities so effect dependencies do not churn. */
const legacyActions = {
  open: (taskId: string) => useAppStore.getState().openComments(taskId),
  close: () => useAppStore.getState().closeComments(),
  setReplyTo: (commentId: string, name: string) =>
    useAppStore.getState().setReplyTo(commentId, name),
  clearReply: () => useAppStore.getState().clearReply(),
  setFilter: (key: CommentFilterKey, value?: boolean) =>
    useAppStore.getState().setCommentFilter(key, value),
  setSearch: (value: string) => useAppStore.getState().setCommentSearch(value),
  toggleDate: (key: string) => useAppStore.getState().toggleCollapsedDate(key),
  setDraft: (taskId: string, value: string) => {
    const userId = activeUserId();
    if (userId) useAppStore.getState().setDraft(userId, taskId, value);
  },
  clearDraft: (taskId: string) => {
    const userId = activeUserId();
    if (userId) useAppStore.getState().clearDraft(userId, taskId);
  },
  setNewMessagesCount: (count: number) => useAppStore.getState().setNewMessagesCount(count),
};

type CommentsUiHook = {
  <T>(selector: (state: CommentsUiState) => T): T;
  getState: () => CommentsUiState;
};

function toCommentsUiState(state: AppStoreState, userId: string | null): CommentsUiState {
  const { comments } = state;
  return {
    openTaskId: comments.openTaskId,
    replyTo: comments.replyTo,
    filters: comments.filters,
    search: comments.search,
    collapsedDateKeys: comments.collapsedDateKeys,
    newMessagesCount: comments.newMessagesCount,
    draftByTask: userId ? (comments.draftsByUser[userId] ?? EMPTY_DRAFTS) : EMPTY_DRAFTS,
    ...legacyActions,
  };
}

function buildCommentsUiHook(): CommentsUiHook {
  function useCommentsUiStore<T>(selector: (state: CommentsUiState) => T): T {
    const userId = useSessionStore((store) => store.userId);
    return useAppStore((store) => selector(toCommentsUiState(store, userId)));
  }

  return Object.assign(useCommentsUiStore, {
    getState: () => toCommentsUiState(useAppStore.getState(), useSessionStore.getState().userId),
  });
}

export const useCommentsUiStore: CommentsUiHook = buildCommentsUiHook();
