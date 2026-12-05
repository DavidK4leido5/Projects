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

interface BoardIndex {
  boardIds: ReadonlySet<string>;
  boardsById: ReadonlyMap<string, Board>;
}

/**
 * Board index cache. Every Kanban card calls a permission hook, so rebuilding
 * a Set/Map per card is wasted work. The workspace boards array is replaced
 * only when the query refetches, which is exactly when the index must change.
 */
const boardIndexCache = new WeakMap<readonly Board[], BoardIndex>();

function boardIndexFor(boards: readonly Board[]): BoardIndex {
  const cached = boardIndexCache.get(boards);
  if (cached) return cached;
  const index: BoardIndex = {
    boardIds: new Set(boards.map((board) => board.id)),
    boardsById: new Map(boards.map((board) => [board.id, board])),
  };
  boardIndexCache.set(boards, index);
  return index;
}

const permissionUserCache = new WeakMap<object, PermissionUser>();

function permissionUserFor(currentUser: {
  id: string;
  role: PermissionUser["role"];
  isActive: boolean;
}): PermissionUser {
  const cached = permissionUserCache.get(currentUser);
  if (cached) return cached;
  const user: PermissionUser = {
    id: currentUser.id,
    role: currentUser.role,
    isActive: currentUser.isActive,
  };
  permissionUserCache.set(currentUser, user);
  return user;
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

  const { boardIds, boardsById } = boardIndexFor(boards);
  const permissionUser = permissionUserFor(currentUser);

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
