import {
  CheckCircle2,
  Copy,
  Loader2,
  MoreHorizontal,
  Pencil,
  Pin,
  Reply,
  RotateCcw,
  Trash2,
  UserCheck,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AttachmentGrid } from "@/components/attachments/attachment-grid";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCommentTime, formatFullTimestamp, sanitizeHtml } from "@/lib/collab-utils";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import { cn } from "@/lib/utils";
import type { TaskComment } from "@/types/collab";
import type { Member } from "@/types/task";
import { UserAvatar } from "./user-avatar";

export interface CommentItemActions {
  onReply: (comment: TaskComment) => void;
  onEdit: (comment: TaskComment) => void;
  onDelete: (comment: TaskComment) => void;
  onResolve: (comment: TaskComment) => void;
  onPin: (comment: TaskComment) => void;
  onAssign: (comment: TaskComment, assigneeId: string | null) => void;
  onMarkUnread: (comment: TaskComment) => void;
}

interface CommentItemProps {
  comment: TaskComment;
  boardId: string;
  assignableMembers: Member[];
  isUnread?: boolean;
  isReply?: boolean;
  search?: string;
  actions: CommentItemActions;
  pendingStatus?: "sending" | "error";
  onRetryPending?: () => void;
  onDeletePending?: () => void;
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function HighlightedText({ text, query }: { text: string; query?: string }) {
  const needle = query?.trim();
  if (!needle) return <>{text}</>;
  const parts = text.split(new RegExp("(" + escapeRegExp(needle) + ")", "ig"));
  return (
    <>
      {parts.map((part, index) =>
        part.toLowerCase() === needle.toLowerCase() ? (
          <mark key={index} className="rounded-sm bg-primary/20 text-inherit">
            {part}
          </mark>
        ) : (
          <span key={index}>{part}</span>
        ),
      )}
    </>
  );
}

function highlightHtml(html: string, query?: string): string {
  const clean = sanitizeHtml(html);
  const needle = query?.trim().toLowerCase();
  if (!needle || typeof DOMParser === "undefined") return clean;
  const doc = new DOMParser().parseFromString(clean, "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const matches: Text[] = [];

  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    const value = node.nodeValue ?? "";
    if (!value.toLowerCase().includes(needle)) continue;
    const parent = node.parentElement;
    if (parent?.closest("pre, code, a")) continue;
    matches.push(node);
  }

  for (const node of matches) {
    const value = node.nodeValue ?? "";
    const lower = value.toLowerCase();
    const fragment = doc.createDocumentFragment();
    let cursor = 0;
    let index = lower.indexOf(needle, cursor);
    while (index !== -1) {
      fragment.append(value.slice(cursor, index));
      const mark = doc.createElement("mark");
      mark.textContent = value.slice(index, index + needle.length);
      fragment.append(mark);
      cursor = index + needle.length;
      index = lower.indexOf(needle, cursor);
    }
    fragment.append(value.slice(cursor));
    node.replaceWith(fragment);
  }

  return doc.body.innerHTML;
}

function authorMember(comment: TaskComment): Member {
  return {
    id: comment.authorId,
    name: comment.authorName,
    email: comment.authorEmail,
    avatarUrl: comment.authorAvatarUrl,
  };
}

export function CommentItem({
  comment,
  boardId,
  assignableMembers,
  isUnread = false,
  isReply = false,
  search,
  actions,
  pendingStatus,
  onRetryPending,
  onDeletePending,
}: CommentItemProps) {
  const [expanded, setExpanded] = useState(false);
  const { can } = usePermissions();
  const author = authorMember(comment);
  const resource = { boardId, isMember: true, commentAuthorId: comment.authorId };
  const canEdit =
    can(ACTIONS.commentUpdateAny, resource) || can(ACTIONS.commentUpdateOwn, resource);
  const canDelete =
    can(ACTIONS.commentDeleteAny, resource) || can(ACTIONS.commentDeleteOwn, resource);
  const canResolve =
    can(ACTIONS.commentResolveAny, resource) || can(ACTIONS.commentResolveOwn, resource);
  const canPin = can(ACTIONS.commentPin, resource);
  const canAssign = can(ACTIONS.commentAssign, resource);
  const isLong = comment.plainText.length > 900 || comment.plainText.split("\n").length > 8;
  const deleted = Boolean(comment.deletedAt);
  const bodyHtml = highlightHtml(comment.bodyHtml, search);

  function copyLink() {
    const url = window.location.origin + window.location.pathname + "#comment-" + comment.id;
    void navigator.clipboard
      .writeText(url)
      .then(() => toast.success("Comment link copied"))
      .catch(() => toast.error("Could not copy the comment link"));
  }

  function confirmDelete() {
    if (!window.confirm("Delete this comment?")) return;
    actions.onDelete(comment);
  }

  return (
    <article
      id={"comment-" + comment.id}
      data-comment-id={comment.id}
      data-unread={isUnread ? "true" : "false"}
      className={cn(
        "group relative flex gap-2.5 py-2",
        isReply && "gap-2",
        isUnread &&
          "before:absolute before:inset-y-1 before:left-0 before:w-0.5 before:rounded-full before:bg-primary",
        deleted && "opacity-70",
        pendingStatus && "opacity-70",
      )}
    >
      <div className={cn("shrink-0", isUnread && "pl-2")}>
        <UserAvatar member={author} size={isReply ? "sm" : "default"} />
      </div>

      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[12px] font-semibold text-foreground">
            <HighlightedText text={comment.authorName || "Deleted user"} query={search} />
          </span>
          <time
            dateTime={comment.createdAt}
            title={formatFullTimestamp(comment.createdAt)}
            className="shrink-0 text-[10px] text-muted-foreground"
          >
            {pendingStatus === "sending"
              ? "Sending…"
              : pendingStatus === "error"
                ? "Failed"
                : formatCommentTime(comment.createdAt)}
          </time>
          {comment.pinned ? (
            <Pin className="size-3 shrink-0 text-muted-foreground" aria-label="Pinned" />
          ) : null}
          {comment.editedAt ? (
            <span
              className="shrink-0 text-[10px] text-muted-foreground"
              title={"Edited " + formatFullTimestamp(comment.editedAt)}
            >
              (edited)
            </span>
          ) : null}
        </div>

        {comment.kind === "post" && comment.title ? (
          <h3 className="mt-0.5 text-[13px] font-semibold text-foreground">
            <HighlightedText text={comment.title} query={search} />
          </h3>
        ) : null}

        {deleted ? (
          <p className="mt-0.5 text-[12px] italic text-muted-foreground">
            This comment was deleted.
          </p>
        ) : (
          <>
            <div
              className={cn("relative mt-0.5", isLong && !expanded && "max-h-44 overflow-hidden")}
            >
              <div className="comment-rich" dangerouslySetInnerHTML={{ __html: bodyHtml }} />
              {isLong && !expanded ? (
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-background to-transparent"
                />
              ) : null}
            </div>
            {isLong ? (
              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                className="mt-0.5 text-[10px] font-medium text-primary hover:underline"
              >
                {expanded ? "Show less" : "Show more"}
              </button>
            ) : null}
          </>
        )}

        {comment.attachments.length > 0 ? (
          <div className="mt-2">
            <AttachmentGrid attachments={comment.attachments} compact={isReply} />
          </div>
        ) : null}

        {comment.assignee ? (
          <p className="mt-1 inline-flex items-center gap-1 rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:text-amber-300">
            <UserCheck className="size-3" aria-hidden="true" />
            Assigned to {comment.assignee.name}
          </p>
        ) : null}

        {comment.resolved ? (
          <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
            <CheckCircle2 className="size-3 text-emerald-500" aria-hidden="true" />
            Resolved
            {comment.resolvedByName ? " by " + comment.resolvedByName : ""}
          </p>
        ) : null}

        {pendingStatus ? (
          <div className="mt-1.5 flex items-center gap-2 text-[10px]">
            {pendingStatus === "sending" ? (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                Sending…
              </span>
            ) : (
              <>
                <span className="text-destructive">Failed to send.</span>
                <button
                  type="button"
                  onClick={onRetryPending}
                  className="font-medium text-primary hover:underline"
                >
                  Retry
                </button>
                <button
                  type="button"
                  onClick={onDeletePending}
                  className="text-muted-foreground hover:underline"
                >
                  Delete
                </button>
              </>
            )}
          </div>
        ) : null}

        {!pendingStatus && !deleted ? (
          <div className="absolute top-0 right-0 z-10 flex items-center gap-0.5 rounded-md border border-border/70 bg-popover p-0.5 opacity-100 shadow-sm transition-opacity sm:pointer-events-none sm:opacity-0 sm:group-focus-within:pointer-events-auto sm:group-focus-within:opacity-100 sm:group-hover:pointer-events-auto sm:group-hover:opacity-100">
            <button
              type="button"
              onClick={() => actions.onReply(comment)}
              aria-label="Reply to comment"
              title="Reply"
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Reply className="size-3" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={copyLink}
              aria-label="Copy link to comment"
              title="Copy link"
              className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <Copy className="size-3" aria-hidden="true" />
            </button>
            {canResolve ? (
              <button
                type="button"
                onClick={() => actions.onResolve(comment)}
                aria-label={comment.resolved ? "Reopen comment" : "Resolve comment"}
                title={comment.resolved ? "Reopen" : "Resolve"}
                className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                {comment.resolved ? (
                  <RotateCcw className="size-3" aria-hidden="true" />
                ) : (
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                )}
              </button>
            ) : null}
            {canEdit ? (
              <button
                type="button"
                onClick={() => actions.onEdit(comment)}
                aria-label="Edit comment"
                title="Edit"
                className="flex size-6 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              >
                <Pencil className="size-3" aria-hidden="true" />
              </button>
            ) : null}
            <DropdownMenu>
              <DropdownMenuTrigger
                aria-label="More comment actions"
                title="More"
                className={cn(
                  buttonVariants({ variant: "ghost", size: "icon-xs" }),
                  "text-muted-foreground",
                )}
              >
                <MoreHorizontal className="size-3.5" aria-hidden="true" />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-40">
                {canAssign ? (
                  <DropdownMenuSub>
                    <DropdownMenuSubTrigger>
                      <UserCheck className="size-3.5" aria-hidden="true" />
                      Assign
                    </DropdownMenuSubTrigger>
                    <DropdownMenuSubContent className="w-44">
                      {comment.assignee ? (
                        <DropdownMenuItem onClick={() => actions.onAssign(comment, null)}>
                          Unassign
                        </DropdownMenuItem>
                      ) : null}
                      {assignableMembers.map((member) => (
                        <DropdownMenuItem
                          key={member.id}
                          disabled={comment.assignee?.id === member.id}
                          onClick={() => actions.onAssign(comment, member.id)}
                        >
                          {member.name}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuSubContent>
                  </DropdownMenuSub>
                ) : null}
                {canPin ? (
                  <DropdownMenuItem onClick={() => actions.onPin(comment)}>
                    <Pin className="size-3.5" aria-hidden="true" />
                    {comment.pinned ? "Unpin comment" : "Pin comment"}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onClick={() => actions.onMarkUnread(comment)}>
                  Mark unread
                </DropdownMenuItem>
                {canDelete ? (
                  <>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem variant="destructive" onClick={confirmDelete}>
                      <Trash2 className="size-3.5" aria-hidden="true" />
                      Delete
                    </DropdownMenuItem>
                  </>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
            {canDelete ? (
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                onClick={confirmDelete}
                aria-label="Delete comment"
                title="Delete"
                className="hidden text-muted-foreground sm:inline-flex"
              >
                <Trash2 className="size-3" aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        ) : null}
      </div>
    </article>
  );
}
