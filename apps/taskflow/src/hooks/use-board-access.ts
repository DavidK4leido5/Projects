import { useWorkspace } from "@/hooks/use-workspace";
import type { BoardRole } from "@/types/collab";

export interface BoardAccess {
  role?: BoardRole;
  isGlobalAdmin: boolean;
  canView: boolean;
  canEdit: boolean;
  canManageMembers: boolean;
}

export function useBoardAccess(boardId?: string): BoardAccess {
  const { boards, currentUser } = useWorkspace();
  const board = boardId ? boards.find((item) => item.id === boardId) : undefined;
  const isGlobalAdmin = currentUser.role === "admin";
  const role = board?.role ?? (isGlobalAdmin ? "admin" : undefined);
  return {
    role,
    isGlobalAdmin,
    canView: Boolean(board),
    canEdit: Boolean(board) && role !== "viewer",
    canManageMembers: Boolean(board) && (isGlobalAdmin || role === "admin"),
  };
}
