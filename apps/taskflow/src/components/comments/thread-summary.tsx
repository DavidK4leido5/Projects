import { ChevronDown, MessageSquare } from "lucide-react";
import { useState } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { formatRelativeTime, getAvatarGradient, getInitials } from "@/lib/collab-utils";
import { cn } from "@/lib/utils";
import type { TaskComment } from "@/types/collab";
import type { Member } from "@/types/task";
import { CommentItem, type CommentItemActions } from "./comment-item";

interface ThreadSummaryProps {
  replies: TaskComment[];
  boardId: string;
  assignableMembers: Member[];
  unreadIds: Set<string>;
  search?: string;
  actions: CommentItemActions;
}

export function ThreadSummary({
  replies,
  boardId,
  assignableMembers,
  unreadIds,
  search,
  actions,
}: ThreadSummaryProps) {
  const [expanded, setExpanded] = useState(false);
  const last = replies[replies.length - 1];
  if (!last) return null;

  const byId = new Map<string, Member>();
  for (const reply of replies) {
    byId.set(reply.authorId, {
      id: reply.authorId,
      name: reply.authorName,
      avatarUrl: reply.authorAvatarUrl,
    });
  }
  const repliers = Array.from(byId.values()).slice(0, 3);

  return (
    <div className="ml-10 border-l border-border/60 pl-2.5">
      <button
        type="button"
        onClick={() => setExpanded((value) => !value)}
        aria-expanded={expanded}
        className="group/thread flex w-full items-center gap-2 rounded-md py-1 text-left text-[10px] text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        <span className="flex -space-x-1.5">
          {repliers.map((member) => (
            <Avatar
              key={member.id}
              size="sm"
              className="size-5 ring-1 ring-background"
              aria-hidden="true"
            >
              <AvatarFallback
                className={cn(
                  "bg-gradient-to-br text-[8px] font-semibold",
                  getAvatarGradient(member.id),
                )}
              >
                {getInitials(member.name)}
              </AvatarFallback>
            </Avatar>
          ))}
        </span>
        <span className="font-medium">
          {replies.length} {replies.length === 1 ? "reply" : "replies"}
        </span>
        <span className="text-muted-foreground/60">·</span>
        <span>last reply {formatRelativeTime(last.createdAt)}</span>
        <ChevronDown
          className={cn(
            "ml-auto size-3 transition-transform",
            expanded ? "rotate-0" : "-rotate-90",
          )}
          aria-hidden="true"
        />
      </button>

      {expanded ? (
        <ul className="mt-0.5 space-y-1 pb-1">
          {replies.map((reply) => (
            <li key={reply.id}>
              <CommentItem
                comment={reply}
                boardId={boardId}
                assignableMembers={assignableMembers}
                isReply
                isUnread={unreadIds.has(reply.id)}
                search={search}
                actions={actions}
              />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function ThreadSummaryIcon() {
  return <MessageSquare className="size-3" aria-hidden="true" />;
}
