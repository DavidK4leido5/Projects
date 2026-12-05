import { useCallback, useMemo } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  can as evaluateCan,
  canAccessBoard as evaluateBoardAccess,
  type Action,
  type PermissionResource,
  type PermissionUser,
} from "@/permissions/policy";
import type { Board } from "@/types/board";

/**
 * Personal boards may expose the owner as a dedicated column. Fall back to the
 * creator so the policy works before and after the API adds that field.
 */
export function boardOwnerId(board: Board): string {
  const ownerId = (board as Board & { ownerId?: string }).ownerId;
  return ownerId ?? board.createdBy;
}

export interface UsePermissionsResult {
  can: (action: Action, resource?: PermissionResource) => boolean;
  canAccessBoard: (boardId: string) => boolean;
  role: PermissionUser["role"];
  isAdmin: boolean;
  isPM: boolean;
  isUser: boolean;
  boardIds: ReadonlySet<string>;
}

export function usePermissions(): UsePermissionsResult {
  const { boards, currentUser } = useWorkspace();

  const boardIds = useMemo(() => new Set(boards.map((board) => board.id)), [boards]);
  const boardsById = useMemo(() => new Map(boards.map((board) => [board.id, board])), [boards]);

  const permissionUser = useMemo<PermissionUser>(
    () => ({
      id: currentUser.id,
      role: currentUser.role,
      isActive: currentUser.isActive,
    }),
    [currentUser.id, currentUser.isActive, currentUser.role],
  );

  const can = useCallback(
    (action: Action, resource: PermissionResource = {}) => {
      const board = resource.boardId ? boardsById.get(resource.boardId) : undefined;
      return evaluateCan(permissionUser, action, {
        ...resource,
        boardKind: resource.boardKind ?? board?.kind,
        isBoardOwner:
          resource.isBoardOwner ?? (board ? boardOwnerId(board) === currentUser.id : undefined),
        isMember:
          resource.isMember ?? (resource.boardId ? boardIds.has(resource.boardId) : undefined),
      });
    },
    [boardIds, boardsById, currentUser.id, permissionUser],
  );

  const canAccessBoard = useCallback(
    (boardId: string) => evaluateBoardAccess(permissionUser, boardId, boardIds),
    [boardIds, permissionUser],
  );

  return useMemo(
    () => ({
      can,
      canAccessBoard,
      role: permissionUser.role,
      isAdmin: permissionUser.role === "ADMIN",
      isPM: permissionUser.role === "PROJECT_MANAGER",
      isUser: permissionUser.role === "USER",
      boardIds,
    }),
    [boardIds, can, canAccessBoard, permissionUser.role],
  );
}
