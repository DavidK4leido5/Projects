import { useCallback, useMemo } from "react";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  can as evaluateCan,
  canAccessBoard as evaluateBoardAccess,
  type Action,
  type PermissionResource,
  type PermissionUser,
} from "@/permissions/policy";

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

  const permissionUser = useMemo<PermissionUser>(
    () => ({
      id: currentUser.id,
      role: currentUser.role,
      isActive: currentUser.isActive,
    }),
    [currentUser.id, currentUser.isActive, currentUser.role],
  );

  const can = useCallback(
    (action: Action, resource: PermissionResource = {}) =>
      evaluateCan(permissionUser, action, {
        ...resource,
        isMember:
          resource.isMember ?? (resource.boardId ? boardIds.has(resource.boardId) : undefined),
      }),
    [boardIds, permissionUser],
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
