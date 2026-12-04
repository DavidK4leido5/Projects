import type { TaskStatus } from "./task";

export const BOARD_KINDS = ["personal", "team", "project"] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export const BOARD_TINTS = ["violet", "pink", "blue", "green", "amber", "rose", "slate"] as const;
export type BoardTint = (typeof BOARD_TINTS)[number];

import type { Member } from "./task";
import type { BoardRole } from "./collab";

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
  role?: BoardRole;
  memberCount?: number;
  taskCounts: Record<TaskStatus, number>;
  progress: number;
}
