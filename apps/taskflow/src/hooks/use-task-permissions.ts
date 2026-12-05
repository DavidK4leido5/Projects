import { useCallback, useMemo } from "react";
import { boardOwnerId, usePermissions } from "@/hooks/use-permissions";
import { useWorkspace } from "@/hooks/use-workspace";
import {
  ACTIONS,
  type PermissionResource,
  type USER_EDITABLE_TASK_FIELDS,
} from "@/permissions/policy";
import type { Board } from "@/types/board";
import type { Task } from "@/types/task";

/** Task fields whose mutation is gated by the task:update field whitelist. */
export type TaskEditableField =
  (typeof USER_EDITABLE_TASK_FIELDS)[number] | "title" | "subtitle" | "boardId";

export interface TaskPermissions {
  board: Board | undefined;
  isPersonalBoard: boolean;
  isBoardOwner: boolean;
  isAssignee: boolean;
  canUpdateField: (field: TaskEditableField) => boolean;
  canUpdateStatus: boolean;
  canMoveTask: boolean;
  canDeleteTask: boolean;
  canCreateTask: boolean;
  canAssignOthers: boolean;
  canAssignSelf: boolean;
  canSetAssignees: (nextAssigneeIds: string[]) => boolean;
  canManageLabels: boolean;
  canManageChecklist: boolean;
  canManageAttachments: boolean;
  canEditDeveloperFields: boolean;
  canComment: boolean;
  canViewComments: boolean;
}

/**
 * Task-scoped permission context. Resolves the board from the workspace so the
 * policy sees its kind and owner, and passes the current assignment state so
 * collaborative board rules mirror the server. Components must pass the task
 * they render; board-wide checks stay on usePermissions.
 */
export function useTaskPermissions(
  task: Task | null | undefined,
  boardId: string,
): TaskPermissions {
  const { boards, currentUser } = useWorkspace();
  const { can } = usePermissions();
  const board = boards.find((item) => item.id === boardId);
  const isPersonalBoard = board?.kind === "personal";
  const isBoardOwner = board ? boardOwnerId(board) === currentUser.id : false;
  const isAssignee = Boolean(task?.assignees.some((assignee) => assignee.id === currentUser.id));

  const resource = useMemo<PermissionResource>(
    () => ({ boardId, isAssignee: task ? isAssignee : undefined }),
    [boardId, isAssignee, task],
  );

  const canUpdateField = useCallback(
    (field: TaskEditableField) => can(ACTIONS.taskUpdate, { ...resource, changedFields: [field] }),
    [can, resource],
  );

  const canSetAssignees = useCallback(
    (nextAssigneeIds: string[]) =>
      can(ACTIONS.taskUpdate, {
        ...resource,
        changedFields: ["assignees"],
        currentAssigneeIds: task?.assignees.map((assignee) => assignee.id) ?? [],
        resultingAssigneeIds: nextAssigneeIds,
      }),
    [can, resource, task],
  );

  return useMemo(() => {
    const canUpdateStatus = can(ACTIONS.taskMove, resource);
    return {
      board,
      isPersonalBoard,
      isBoardOwner,
      isAssignee,
      canUpdateField,
      canUpdateStatus,
      canMoveTask: canUpdateStatus,
      canDeleteTask: can(ACTIONS.taskDelete, { boardId }),
      canCreateTask: can(ACTIONS.taskCreate, { boardId }),
      canAssignOthers: can(ACTIONS.taskAssignOthers, { boardId }),
      canAssignSelf: can(ACTIONS.taskAssignSelf, {
        boardId,
        targetUserId: currentUser.id,
      }),
      canSetAssignees,
      canManageLabels: can(ACTIONS.taskUpdate, { ...resource, changedFields: ["labels"] }),
      canManageChecklist: can(ACTIONS.taskUpdate, { ...resource, changedFields: ["checklist"] }),
      canManageAttachments: can(ACTIONS.taskUpdate, {
        ...resource,
        changedFields: ["attachments"],
      }),
      // Developer fields follow the pull-request field rule; personal owners and
      // assignees can edit them, everyone else gets disabled inputs.
      canEditDeveloperFields: canUpdateField("pullRequestUrl"),
      canComment: can(ACTIONS.commentCreate, { boardId }),
      canViewComments: can(ACTIONS.commentView, { boardId }),
    };
  }, [
    board,
    boardId,
    can,
    canSetAssignees,
    canUpdateField,
    currentUser.id,
    isAssignee,
    isBoardOwner,
    isPersonalBoard,
    resource,
  ]);
}

/**
 * Lightweight board-scoped check for Kanban cards, which only need the comment
 * surface flag. Avoids building the full task permission object per card.
 */
export function useCanViewComments(boardId: string): boolean {
  const { can } = usePermissions();
  return can(ACTIONS.commentView, { boardId });
}
