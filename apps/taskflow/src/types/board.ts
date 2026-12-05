import type { TaskStatus } from "./task";

export const BOARD_KINDS = ["personal", "team", "project"] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export const BOARD_TINTS = ["violet", "pink", "blue", "green", "amber", "rose", "slate"] as const;
export type BoardTint = (typeof BOARD_TINTS)[number];

import type { Role } from "@/permissions/policy";
import type { Member } from "./task";

export interface Board {
  id: string;
  name: string;
  description?: string;
  kind: BoardKind;
  icon: string;
  tint: BoardTint;
  pinned: boolean;
  archived: boolean;
  members: Member[];
  updatedAt: string;
  createdBy: string;
  role?: Role;
  memberCount?: number;
  taskCounts: Record<TaskStatus, number>;
  progress: number;
}

/** Personal boards are private to a single owner; team and project boards are collaborative. */
export function isPersonalBoard(board: Pick<Board, "kind">): boolean {
  return board.kind === "personal";
}
