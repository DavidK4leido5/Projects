import type { Role } from "@/permissions/policy";
import type { Member } from "./task";

export interface Profile extends Member {
  email: string;
  role: Role;
  isActive: boolean;
}

export interface BoardMembership {
  userId: string;
  email: string;
  name: string;
  avatarUrl?: string;
  role: Role;
  isActive: boolean;
  addedAt?: string;
}

export interface AdminUser extends Profile {
  boards: Array<{ id: string; name: string }>;
  createdAt?: string;
}

export interface Attachment {
  id: string;
  taskId: string;
  commentId?: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  storagePath: string;
  width?: number;
  height?: number;
  durationSec?: number;
  uploadedBy: string;
  uploadedByName: string;
  createdAt: string;
}

export type CommentKind = "comment" | "post";

export interface TaskComment {
  id: string;
  taskId: string;
  /** Monotonic per-task comment sequence; the read cursor compares against it. */
  seq: number;
  parentId?: string;
  kind: CommentKind;
  title?: string;
  bodyHtml: string;
  plainText: string;
  authorId: string;
  authorName: string;
  authorEmail: string;
  authorAvatarUrl?: string;
  mentions: Member[];
  attachments: Attachment[];
  assignee?: Member;
  resolved: boolean;
  resolvedByName?: string;
  resolvedAt?: string;
  pinned: boolean;
  editedAt?: string;
  deletedAt?: string;
  createdAt: string;
  updatedAt: string;
  replies: TaskComment[];
}

export interface TaskActivity {
  id: string;
  taskId: string;
  actorId: string;
  actorName: string;
  actorEmail: string;
  type: string;
  text: string;
  payload: Record<string, unknown>;
  createdAt: string;
}

export interface CommentWatcher {
  userId: string;
  email: string;
  name: string;
  avatarUrl?: string;
}

export interface CommentThread {
  comments: TaskComment[];
  activity: TaskActivity[];
  watchers: CommentWatcher[];
  watching: boolean;
  lastReadAt?: string;
  /** Highest comment seq this user has read; 0 (or missing) means nothing read. */
  lastReadSeq?: number;
}

export interface CreateCommentInput {
  kind?: "comment" | "post";
  title?: string;
  bodyHtml: string;
  plainText: string;
  parentId?: string;
  assigneeId?: string;
  mentionIds?: string[];
  attachments?: Array<{
    storagePath: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    width?: number;
    height?: number;
    durationSec?: number;
  }>;
}

export interface UpdateCommentInput {
  bodyHtml?: string;
  plainText?: string;
  resolved?: boolean;
  assigneeId?: string | null;
  pinned?: boolean;
}
