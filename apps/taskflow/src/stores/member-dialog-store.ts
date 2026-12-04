import { create } from "zustand";

interface MemberDialogState {
  open: boolean;
  boardId: string | null;
  show: (boardId: string) => void;
  hide: () => void;
}

export const useMemberDialogStore = create<MemberDialogState>((set) => ({
  open: false,
  boardId: null,
  show: (boardId) => set({ open: true, boardId }),
  hide: () => set({ open: false, boardId: null }),
}));

export const selectMemberDialogOpen = (state: MemberDialogState) => state.open;
export const selectMemberDialogBoardId = (state: MemberDialogState) => state.boardId;
