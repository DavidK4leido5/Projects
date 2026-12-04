"use client";

import { Send } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { currentUser } from "@/lib/mock-data";
import { formatRelativeTime, getAvatarGradient, getInitials } from "@/lib/task-utils";
import { cn } from "@/lib/utils";
import type { Member, Task } from "@/types/task";

export interface TaskComment {
  id: string;
  author: Member;
  body: string;
  createdAt: string;
}

const SEEDED_COMMENT_BODIES = [
  "Picked this up. I left a few notes in the description, shout if anything is missing.",
  "Looks good to me. Can we tighten the scope before the next review?",
];

/**
 * Local comment thread seeded from the task activity so the demo has content
 * without a comments query.
 *
 * INTEGRATION: replace with the task comments query and drop the seeding.
 */
export function buildInitialComments(task: Task): TaskComment[] {
  return task.activity.slice(0, 2).map((entry, index) => ({
    id: `comment-${entry.id}`,
    author: entry.actor ?? currentUser,
    body: SEEDED_COMMENT_BODIES[index % SEEDED_COMMENT_BODIES.length] ?? "Looks good.",
    createdAt: entry.at,
  }));
}

function CommentAvatar({ member }: { member: Member }) {
  return (
    <Avatar size="sm" aria-hidden="true">
      {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt="" /> : null}
      <AvatarFallback
        className={cn("bg-gradient-to-br text-[10px] font-semibold", getAvatarGradient(member.id))}
      >
        {getInitials(member.name)}
      </AvatarFallback>
    </Avatar>
  );
}

function ActivityTimeline({ task }: { task: Task }) {
  if (task.activity.length === 0) {
    return <p className="text-[12px] text-muted-foreground">No activity yet.</p>;
  }

  return (
    <ol className="relative mt-1 space-y-3.5 border-l border-border/70 pl-4">
      {task.activity.map((entry) => (
        <li key={entry.id} className="relative">
          <span
            aria-hidden="true"
            className="absolute top-1.5 -left-[21px] size-2 rounded-full border-2 border-background bg-muted-foreground/40"
          />
          <p className="text-[12px] leading-relaxed text-foreground/90">
            <span className="font-medium text-foreground">{entry.actor?.name ?? "Someone"}</span>{" "}
            {entry.text}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">{formatRelativeTime(entry.at)}</p>
        </li>
      ))}
    </ol>
  );
}

interface TaskActivityProps {
  task: Task;
  comments: TaskComment[];
  onAddComment: (body: string) => void;
}

/**
 * Activity + comments tabs. The composer sticks above the mobile bottom action
 * bar (bottom offset = bar height + safe area) and returns to normal flow on
 * desktop.
 */
export function TaskActivity({ task, comments, onAddComment }: TaskActivityProps) {
  const [draft, setDraft] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  function submit() {
    const body = draft.trim();
    if (!body) return;
    onAddComment(body);
    setDraft("");
    textareaRef.current?.focus();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submit();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  }

  return (
    <section aria-label="Activity and comments" className="min-w-0">
      <Tabs defaultValue="activity" className="gap-0">
        <TabsList
          variant="line"
          className="h-8 w-full justify-start gap-4 border-b border-border/60"
        >
          <TabsTrigger value="activity" className="flex-none px-0 text-[12px]">
            Activity
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {task.activity.length}
            </span>
          </TabsTrigger>
          <TabsTrigger value="comments" className="flex-none px-0 text-[12px]">
            Comments
            <span className="text-[10px] tabular-nums text-muted-foreground">
              {comments.length}
            </span>
          </TabsTrigger>
        </TabsList>

        <TabsContent value="activity" className="pt-3">
          <ActivityTimeline task={task} />
        </TabsContent>

        <TabsContent value="comments" className="pt-3 pb-28 lg:pb-0">
          {comments.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border/70 px-3 py-4 text-center text-[11px] text-muted-foreground">
              No comments yet. Start the conversation.
            </p>
          ) : (
            <ul className="space-y-4">
              {comments.map((comment) => (
                <li key={comment.id} className="flex gap-2.5">
                  <CommentAvatar member={comment.author} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline gap-2">
                      <span className="text-[12px] font-medium">{comment.author.name}</span>
                      <span className="text-[11px] text-muted-foreground">
                        {formatRelativeTime(comment.createdAt)}
                      </span>
                    </div>
                    <p className="mt-0.5 whitespace-pre-wrap text-[13px] leading-relaxed text-foreground/90">
                      {comment.body}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}

          <form
            onSubmit={handleSubmit}
            className="fixed inset-x-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 rounded-xl border border-border/70 bg-background/95 p-2 backdrop-blur sm:inset-x-4 lg:static lg:mt-4"
          >
            <label htmlFor="comment-composer" className="sr-only">
              Add a comment
            </label>
            <Textarea
              id="comment-composer"
              ref={textareaRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Write a comment…"
              rows={1}
              enterKeyHint="send"
              className="min-h-8 resize-none border-0 bg-transparent px-1.5 py-1 text-[13px] shadow-none focus-visible:ring-0"
            />
            <div className="flex items-center justify-between gap-2 pt-1">
              <span className="pl-1 text-[10px] text-muted-foreground">
                Enter to send · Shift+Enter for a new line
              </span>
              <Button type="submit" size="sm" disabled={draft.trim().length === 0}>
                <Send className="size-3.5" aria-hidden="true" />
                Send
              </Button>
            </div>
          </form>
        </TabsContent>
      </Tabs>
    </section>
  );
}
