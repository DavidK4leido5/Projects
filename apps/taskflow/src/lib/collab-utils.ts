import DOMPurify from "dompurify";
import { format, formatDistanceToNowStrict, isSameDay, isToday, isYesterday } from "date-fns";
import type { Attachment, TaskActivity, TaskComment } from "@/types/collab";
import type { Member } from "@/types/task";

export { getAvatarGradient, getInitials } from "@/lib/task-utils";

export interface CommentFilters {
  comments: boolean;
  activity: boolean;
  mentions: boolean;
  assigned: boolean;
  attachments: boolean;
  unresolved: boolean;
}

export const DEFAULT_COMMENT_FILTERS: CommentFilters = {
  comments: true,
  activity: true,
  mentions: false,
  assigned: false,
  attachments: false,
  unresolved: false,
};

export type CollabFeedItem =
  | {
      kind: "comment";
      id: string;
      createdAt: string;
      comment: TaskComment;
    }
  | {
      kind: "activity";
      id: string;
      createdAt: string;
      activity: TaskActivity;
    };

export interface FeedGroup {
  key: string;
  label: string;
  items: CollabFeedItem[];
}

function toDate(value: string | Date): Date {
  const date = typeof value === "string" ? new Date(value) : value;
  return Number.isNaN(date.getTime()) ? new Date() : date;
}

export function getDateKey(value: string | Date): string {
  return format(toDate(value), "yyyy-MM-dd");
}

export function formatDateSeparator(value: string | Date): string {
  const date = toDate(value);
  if (isToday(date)) return "Today";
  if (isYesterday(date)) return "Yesterday";
  return format(date, "EEEE, MMMM do, yyyy");
}

export function formatRelativeTime(value: string | Date): string {
  return formatDistanceToNowStrict(toDate(value), { addSuffix: true });
}

export function formatCommentTime(value: string | Date): string {
  const date = toDate(value);
  if (isSameDay(date, new Date())) return format(date, "h:mm a");
  return formatRelativeTime(date);
}

export function formatFullTimestamp(value: string | Date): string {
  return format(toDate(value), "MMM d, yyyy 'at' h:mm a");
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  return (bytes / (1024 * 1024)).toFixed(1) + " MB";
}

export function htmlToPlainText(html: string): string {
  if (!html) return "";
  if (typeof DOMParser === "undefined") {
    return html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/(p|div|li|blockquote|pre|h[1-6])>/gi, "\n")
      .replace(/<[^>]*>/g, "")
      .replace(/&nbsp;/gi, " ")
      .replace(/&amp;/gi, "&")
      .replace(/&lt;/gi, "<")
      .replace(/&gt;/gi, ">")
      .replace(/\n{3,}/g, "\n\n")
      .trim();
  }

  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.querySelectorAll("br").forEach((node) => node.replaceWith("\n"));
  doc
    .querySelectorAll("p,div,li,blockquote,pre,h1,h2,h3,h4,h5,h6")
    .forEach((node) => node.append("\n"));
  return (doc.body.textContent ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const plainTextFromHtml = htmlToPlainText;

const ALLOWED_TAGS = [
  "a",
  "b",
  "blockquote",
  "br",
  "code",
  "div",
  "em",
  "h1",
  "h2",
  "h3",
  "h4",
  "hr",
  "i",
  "input",
  "label",
  "li",
  "ol",
  "p",
  "pre",
  "s",
  "span",
  "strike",
  "strong",
  "u",
  "ul",
];

const ALLOWED_ATTR = [
  "href",
  "title",
  "target",
  "rel",
  "class",
  "data-type",
  "data-id",
  "data-label",
  "data-checked",
  "type",
  "checked",
  "disabled",
];

export function sanitizeCommentHtml(html: string): string {
  if (!html) return "";
  const clean = DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
    ALLOW_UNKNOWN_PROTOCOLS: false,
  });

  if (typeof document === "undefined") return clean;

  const template = document.createElement("template");
  template.innerHTML = clean;
  template.content.querySelectorAll("a").forEach((link) => {
    link.setAttribute("target", "_blank");
    link.setAttribute("rel", "noopener noreferrer");
  });
  return template.innerHTML;
}

export const sanitizeHtml = sanitizeCommentHtml;

const isAssignedSeq = (value: number | undefined): value is number =>
  typeof value === "number" && value > 0;

function flattenThread(comments: TaskComment[]): TaskComment[] {
  const flat: TaskComment[] = [];
  for (const comment of comments) {
    flat.push(comment, ...(comment.replies ?? []));
  }
  return flat;
}

/**
 * Backend order is seq asc; activity and legacy rows without a seq fall back to
 * createdAt. Sorting by seq keeps the feed bottom aligned with the read cursor.
 */
function compareComments(a: TaskComment, b: TaskComment): number {
  if (isAssignedSeq(a.seq) && isAssignedSeq(b.seq) && a.seq !== b.seq) {
    return a.seq - b.seq;
  }
  return a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id);
}

export function groupThreads(comments: TaskComment[]): TaskComment[] {
  const byId = new Map<string, TaskComment>();
  const allComments = new Map<string, TaskComment>();
  for (const comment of comments) {
    allComments.set(comment.id, comment);
    for (const reply of comment.replies ?? []) allComments.set(reply.id, reply);
  }
  for (const comment of allComments.values()) {
    byId.set(comment.id, { ...comment, replies: [] });
  }

  const roots: TaskComment[] = [];
  for (const comment of allComments.values()) {
    const current = byId.get(comment.id);
    if (!current) continue;
    const parent = comment.parentId ? byId.get(comment.parentId) : undefined;
    if (parent) {
      parent.replies.push(current);
    } else {
      roots.push(current);
    }
  }

  for (const comment of byId.values()) {
    comment.replies.sort(compareComments);
  }
  roots.sort(compareComments);
  return roots;
}

export function sortFeed(comments: TaskComment[], activity: TaskActivity[]): CollabFeedItem[] {
  const items: CollabFeedItem[] = [
    ...comments
      .filter((comment) => !comment.parentId)
      .map((comment) => ({
        kind: "comment" as const,
        id: comment.id,
        createdAt: comment.createdAt,
        comment,
      })),
    ...activity.map((entry) => ({
      kind: "activity" as const,
      id: entry.id,
      createdAt: entry.createdAt,
      activity: entry,
    })),
  ];

  return items.sort((a, b) => {
    const aSeq = a.kind === "comment" && isAssignedSeq(a.comment.seq) ? a.comment.seq : undefined;
    const bSeq = b.kind === "comment" && isAssignedSeq(b.comment.seq) ? b.comment.seq : undefined;
    if (aSeq !== undefined && bSeq !== undefined && aSeq !== bSeq) return aSeq - bSeq;
    const byDate = a.createdAt.localeCompare(b.createdAt);
    return byDate === 0 ? a.id.localeCompare(b.id) : byDate;
  });
}

export function groupFeedByDate(items: CollabFeedItem[]): FeedGroup[] {
  const groups = new Map<string, FeedGroup>();
  for (const item of items) {
    const key = getDateKey(item.createdAt);
    const group = groups.get(key);
    if (group) {
      group.items.push(item);
    } else {
      groups.set(key, {
        key,
        label: formatDateSeparator(item.createdAt),
        items: [item],
      });
    }
  }
  return Array.from(groups.values());
}

export function filterFeed(
  items: CollabFeedItem[],
  filters: CommentFilters,
  currentUserId: string,
): CollabFeedItem[] {
  const hasCommentFilter =
    filters.mentions || filters.assigned || filters.attachments || filters.unresolved;

  return items.filter((item) => {
    if (item.kind === "activity") return filters.activity && !hasCommentFilter;
    if (!filters.comments) return false;

    const comment = item.comment;
    if (filters.mentions && !comment.mentions.some((member) => member.id === currentUserId)) {
      return false;
    }
    if (filters.assigned && comment.assignee?.id !== currentUserId) return false;
    if (filters.attachments && comment.attachments.length === 0) return false;
    if (filters.unresolved && (comment.resolved || comment.deletedAt)) return false;
    return true;
  });
}

export function isEditable(comment: TaskComment, userId: string): boolean {
  return !comment.deletedAt && comment.authorId === userId;
}

export function canDeleteComment(comment: TaskComment, userId: string, isAdmin = false): boolean {
  return !comment.deletedAt && (comment.authorId === userId || isAdmin);
}

export interface CommentReadCursor {
  lastReadSeq?: number;
  lastReadAt?: string;
}

export interface UnreadCommentCandidate {
  /** Missing on payloads that predate the read cursor; falls back to lastReadAt. */
  seq?: number;
  createdAt: string;
  authorId: string;
  deletedAt?: string;
}

/**
 * A comment is unread when someone else wrote it, it is not deleted, and it
 * sits past this user's read cursor. Seq is authoritative when both sides have
 * one; payloads without seq keep the timestamp comparison. Activity never
 * reaches this helper, so system entries are never unread.
 */
export function isUnread(
  comment: UnreadCommentCandidate,
  cursor: CommentReadCursor | undefined,
  userId: string,
): boolean {
  if (comment.authorId === userId || comment.deletedAt) return false;
  if (typeof comment.seq === "number" && typeof cursor?.lastReadSeq === "number") {
    return comment.seq > cursor.lastReadSeq;
  }
  if (!cursor?.lastReadAt) return false;
  return comment.createdAt > cursor.lastReadAt;
}

/** IDs of comments this user has not read yet, replies included. */
export function unreadCommentIds(
  comments: TaskComment[],
  cursor: CommentReadCursor | undefined,
  userId: string,
): Set<string> {
  const ids = new Set<string>();
  for (const comment of flattenThread(comments)) {
    if (isUnread(comment, cursor, userId)) ids.add(comment.id);
  }
  return ids;
}

/** Highest server-assigned comment seq in the thread, replies included. */
export function maxCommentSeq(comments: TaskComment[]): number | undefined {
  let max: number | undefined;
  for (const comment of flattenThread(comments)) {
    if (!isAssignedSeq(comment.seq)) continue;
    if (max === undefined || comment.seq > max) max = comment.seq;
  }
  return max;
}

/** Server-assigned seq for one comment or reply, when it has one. */
export function commentSeqById(
  comments: TaskComment[],
  commentId: string | undefined,
): number | undefined {
  if (!commentId) return undefined;
  const match = flattenThread(comments).find((comment) => comment.id === commentId);
  return match && isAssignedSeq(match.seq) ? match.seq : undefined;
}

function latestLiveComment(comments: TaskComment[]): TaskComment | undefined {
  let latest: TaskComment | undefined;
  for (const comment of flattenThread(comments)) {
    if (!isAssignedSeq(comment.seq) || comment.deletedAt) continue;
    if (!latest || comment.seq > (latest.seq ?? 0)) latest = comment;
  }
  return latest;
}

/** Highest seq among live (non-deleted) comments, replies included. */
export function maxLiveCommentSeq(comments: TaskComment[]): number | undefined {
  return latestLiveComment(comments)?.seq;
}

/**
 * ID that can anchor a read cursor: the highest seq among persisted, non-deleted
 * comments, replies included. Deleted rows are rejected by the API and
 * optimistic rows carry seq 0, so neither can anchor a read.
 */
export function latestCommentId(comments: TaskComment[]): string | undefined {
  return latestLiveComment(comments)?.id;
}

export function isImageAttachment(attachment: Pick<Attachment, "mimeType">): boolean {
  return attachment.mimeType.startsWith("image/");
}

export function isPdfAttachment(attachment: Pick<Attachment, "mimeType">): boolean {
  return attachment.mimeType === "application/pdf";
}

export function isDocxAttachment(attachment: Pick<Attachment, "mimeType">): boolean {
  return attachment.mimeType.includes("wordprocessingml.document");
}

export function isSpreadsheetAttachment(attachment: Pick<Attachment, "mimeType">): boolean {
  return (
    attachment.mimeType === "application/vnd.ms-excel" ||
    attachment.mimeType.includes("spreadsheetml.sheet") ||
    attachment.mimeType === "text/csv"
  );
}

export function isPreviewableAttachment(attachment: Pick<Attachment, "mimeType">): boolean {
  return (
    isImageAttachment(attachment) ||
    isPdfAttachment(attachment) ||
    isDocxAttachment(attachment) ||
    isSpreadsheetAttachment(attachment)
  );
}

export function mentionIdsFromHtml(html: string): string[] {
  if (!html || typeof DOMParser === "undefined") return [];
  const doc = new DOMParser().parseFromString(html, "text/html");
  const ids = new Set<string>();
  doc.querySelectorAll("[data-type='mention'][data-id]").forEach((node) => {
    const id = node.getAttribute("data-id");
    if (id) ids.add(id);
  });
  return Array.from(ids);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => part[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
}

export function memberLabel(member: Member | undefined): string {
  return member?.name?.trim() || "Deleted user";
}
