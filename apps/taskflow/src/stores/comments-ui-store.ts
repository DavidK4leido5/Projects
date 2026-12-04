import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import type { AttachmentDescriptor } from "@/lib/collab-api";
import { DEFAULT_COMMENT_FILTERS, type CommentFilters } from "@/lib/collab-utils";

export type CommentFilterKey = keyof CommentFilters;

export interface ReplyTarget {
  commentId: string;
  name: string;
}

export interface PendingAttachment extends AttachmentDescriptor {
  id: string;
  previewUrl?: string;
}

interface CommentsUiState {
  openTaskId: string | null;
  open: (taskId: string) => void;
  close: () => void;

  replyTo: ReplyTarget | null;
  setReplyTo: (commentId: string, name: string) => void;
  clearReply: () => void;

  filters: CommentFilters;
  setFilter: (key: CommentFilterKey, value?: boolean) => void;

  search: string;
  setSearch: (value: string) => void;

  collapsedDateKeys: string[];
  toggleDate: (key: string) => void;

  draftByTask: Record<string, string>;
  setDraft: (taskId: string, value: string) => void;
  clearDraft: (taskId: string) => void;

  newMessagesCount: number;
  setNewMessagesCount: (count: number) => void;

  pendingAttachmentsByTask: Record<string, PendingAttachment[]>;
  addPendingAttachment: (taskId: string, attachment: PendingAttachment) => void;
  removePendingAttachment: (taskId: string, attachmentId: string) => void;
  clearPending: (taskId: string) => void;
}

export const useCommentsUiStore = create<CommentsUiState>()(
  persist(
    (set) => ({
      openTaskId: null,
      open: (taskId) => set({ openTaskId: taskId }),
      close: () => set({ openTaskId: null }),

      replyTo: null,
      setReplyTo: (commentId, name) => set({ replyTo: { commentId, name } }),
      clearReply: () => set({ replyTo: null }),

      filters: { ...DEFAULT_COMMENT_FILTERS },
      setFilter: (key, value) =>
        set((state) => ({
          filters: {
            ...state.filters,
            [key]: value ?? !state.filters[key],
          },
        })),

      search: "",
      setSearch: (value) => set({ search: value }),

      collapsedDateKeys: [],
      toggleDate: (key) =>
        set((state) => ({
          collapsedDateKeys: state.collapsedDateKeys.includes(key)
            ? state.collapsedDateKeys.filter((item) => item !== key)
            : [...state.collapsedDateKeys, key],
        })),

      draftByTask: {},
      setDraft: (taskId, value) =>
        set((state) => ({
          draftByTask: {
            ...state.draftByTask,
            [taskId]: value,
          },
        })),
      clearDraft: (taskId) =>
        set((state) => {
          const draftByTask = { ...state.draftByTask };
          delete draftByTask[taskId];
          return { draftByTask };
        }),

      newMessagesCount: 0,
      setNewMessagesCount: (count) => set({ newMessagesCount: Math.max(0, count) }),

      pendingAttachmentsByTask: {},
      addPendingAttachment: (taskId, attachment) =>
        set((state) => ({
          pendingAttachmentsByTask: {
            ...state.pendingAttachmentsByTask,
            [taskId]: [...(state.pendingAttachmentsByTask[taskId] ?? []), attachment],
          },
        })),
      removePendingAttachment: (taskId, attachmentId) =>
        set((state) => ({
          pendingAttachmentsByTask: {
            ...state.pendingAttachmentsByTask,
            [taskId]: (state.pendingAttachmentsByTask[taskId] ?? []).filter(
              (attachment) => attachment.id !== attachmentId,
            ),
          },
        })),
      clearPending: (taskId) =>
        set((state) => {
          const pendingAttachmentsByTask = { ...state.pendingAttachmentsByTask };
          delete pendingAttachmentsByTask[taskId];
          return { pendingAttachmentsByTask };
        }),
    }),
    {
      name: "taskflow-comments-ui",
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ draftByTask: state.draftByTask }),
    },
  ),
);

export const useCommentsStore = useCommentsUiStore;

export const selectOpenTaskId = (state: CommentsUiState) => state.openTaskId;
export const selectReplyTo = (state: CommentsUiState) => state.replyTo;
export const selectFilters = (state: CommentsUiState) => state.filters;
export const selectFilter = (key: CommentFilterKey) => (state: CommentsUiState) =>
  state.filters[key];
export const selectSearch = (state: CommentsUiState) => state.search;
export const selectCollapsedDateKeys = (state: CommentsUiState) => state.collapsedDateKeys;
export const selectNewMessagesCount = (state: CommentsUiState) => state.newMessagesCount;
export const selectDraftForTask = (taskId: string) => (state: CommentsUiState) =>
  state.draftByTask[taskId] ?? "";
export const selectPendingAttachments = (taskId: string) => (state: CommentsUiState) =>
  state.pendingAttachmentsByTask[taskId] ?? EMPTY_PENDING_ATTACHMENTS;

const EMPTY_PENDING_ATTACHMENTS: PendingAttachment[] = [];
