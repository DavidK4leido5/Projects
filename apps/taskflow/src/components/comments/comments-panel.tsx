import { useCallback, useState } from "react";
import { toast } from "sonner";
import {
  useCreateComment,
  useDeleteComment,
  useBoardMembers,
  useMarkTaskRead,
  useTaskThread,
  useUpdateComment,
} from "@/hooks/use-collab";
import { useWorkspace } from "@/hooks/use-workspace";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import { useCommentsUiStore } from "@/stores/comments-ui-store";
import type { CreateCommentInput, TaskComment, UpdateCommentInput } from "@/types/collab";
import type { Task } from "@/types/task";
import { CommentsHeader } from "./comments-header";
import { CommentFeed } from "./comment-feed";
import { CommentComposer } from "./comment-composer";
import type { PendingCommentState } from "./comments-types";
import { TypingIndicator, useTypingPresence } from "./typing-indicator";

export function CommentsPanel({ task }: { task: Task }) {
  const thread = useTaskThread(task.id);
  const boardMembers = useBoardMembers(task.boardId);
  const { currentUser, members } = useWorkspace();
  const { can } = usePermissions();
  const canComment = can(ACTIONS.commentCreate, { boardId: task.boardId });
  const canViewComments = can(ACTIONS.commentView, { boardId: task.boardId });
  const resourceFor = (comment?: TaskComment) => ({
    boardId: task.boardId,
    commentAuthorId: comment?.authorId,
  });
  const { typers, notifyTyping } = useTypingPresence(task.id, currentUser);
  const createComment = useCreateComment();
  const updateComment = useUpdateComment();
  const deleteComment = useDeleteComment();
  const markTaskRead = useMarkTaskRead();

  const setReplyTo = useCommentsUiStore((state) => state.setReplyTo);
  const clearReply = useCommentsUiStore((state) => state.clearReply);
  const search = useCommentsUiStore((state) => state.search);

  const [searchOpen, setSearchOpen] = useState(false);
  const [editing, setEditing] = useState<TaskComment | null>(null);
  const [pending, setPending] = useState<PendingCommentState[]>([]);

  const handleMarkRead = useCallback(() => {
    markTaskRead.mutate(task.id);
  }, [markTaskRead, task.id]);

  async function handleCreate(input: CreateCommentInput): Promise<boolean> {
    if (!canComment) return false;
    const key = crypto.randomUUID();
    const extras = input as CreateCommentInput & {
      kind?: "comment" | "post";
      title?: string;
    };
    const now = new Date().toISOString();
    const optimistic: TaskComment = {
      id: key,
      taskId: task.id,
      parentId: input.parentId,
      kind: extras.kind === "post" ? "post" : "comment",
      title: extras.title,
      bodyHtml: input.bodyHtml,
      plainText: input.plainText,
      authorId: currentUser.id,
      authorName: currentUser.name,
      authorEmail: currentUser.email ?? "",
      authorAvatarUrl: currentUser.avatarUrl,
      mentions: [],
      attachments: [],
      resolved: false,
      pinned: false,
      createdAt: now,
      updatedAt: now,
      replies: [],
    };

    setPending((current) => [...current, { key, comment: optimistic, input, status: "sending" }]);

    try {
      await createComment.mutateAsync({ taskId: task.id, input });
      setPending((current) => current.filter((entry) => entry.key !== key));
      return true;
    } catch (error) {
      setPending((current) =>
        current.map((entry) =>
          entry.key === key ? { ...entry, status: "error" as const } : entry,
        ),
      );
      toast.error(error instanceof Error ? error.message : "Could not send the comment");
      return true;
    }
  }

  async function handleUpdate(input: UpdateCommentInput): Promise<boolean> {
    if (!editing) return false;
    const resource = resourceFor(editing);
    if (!can(ACTIONS.commentUpdateAny, resource) && !can(ACTIONS.commentUpdateOwn, resource)) {
      return false;
    }
    try {
      await updateComment.mutateAsync({
        taskId: task.id,
        commentId: editing.id,
        input,
      });
      setEditing(null);
      toast.success("Comment updated");
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not update the comment");
      return false;
    }
  }

  async function retryPending(key: string) {
    if (!canComment) return;
    const entry = pending.find((item) => item.key === key);
    if (!entry) return;
    setPending((current) =>
      current.map((item) => (item.key === key ? { ...item, status: "sending" as const } : item)),
    );
    try {
      await createComment.mutateAsync({ taskId: task.id, input: entry.input });
      setPending((current) => current.filter((item) => item.key !== key));
    } catch (error) {
      setPending((current) =>
        current.map((item) => (item.key === key ? { ...item, status: "error" as const } : item)),
      );
      toast.error(error instanceof Error ? error.message : "Could not send the comment");
    }
  }

  function deletePending(key: string) {
    setPending((current) => current.filter((item) => item.key !== key));
  }

  function handleReply(comment: TaskComment) {
    setEditing(null);
    setReplyTo(comment.id, comment.authorName);
  }

  function handleEdit(comment: TaskComment) {
    clearReply();
    setEditing(comment);
  }

  function handleDelete(comment: TaskComment) {
    const resource = resourceFor(comment);
    if (!can(ACTIONS.commentDeleteAny, resource) && !can(ACTIONS.commentDeleteOwn, resource)) {
      return;
    }
    deleteComment.mutate(
      { taskId: task.id, commentId: comment.id },
      {
        onSuccess: () => toast.success("Comment deleted"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not delete the comment"),
      },
    );
  }

  function handleResolve(comment: TaskComment) {
    const resource = resourceFor(comment);
    if (!can(ACTIONS.commentResolveAny, resource) && !can(ACTIONS.commentResolveOwn, resource)) {
      return;
    }
    updateComment.mutate(
      {
        taskId: task.id,
        commentId: comment.id,
        input: { resolved: !comment.resolved },
      },
      {
        onSuccess: () => toast.success(comment.resolved ? "Comment reopened" : "Comment resolved"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the comment"),
      },
    );
  }

  function handleAssign(comment: TaskComment, assigneeId: string | null) {
    if (!can(ACTIONS.commentAssign, resourceFor(comment))) return;
    updateComment.mutate(
      {
        taskId: task.id,
        commentId: comment.id,
        input: { assigneeId },
      },
      {
        onSuccess: () => toast.success(assigneeId ? "Comment assigned" : "Comment unassigned"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not assign the comment"),
      },
    );
  }

  function handlePin(comment: TaskComment) {
    if (!can(ACTIONS.commentPin, resourceFor(comment))) return;
    updateComment.mutate(
      {
        taskId: task.id,
        commentId: comment.id,
        input: { pinned: !comment.pinned },
      },
      {
        onSuccess: () => toast.success(comment.pinned ? "Comment unpinned" : "Comment pinned"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the comment"),
      },
    );
  }

  if (!canViewComments) return null;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col bg-background">
      <CommentsHeader
        task={task}
        thread={thread}
        members={members}
        currentUserId={currentUser.id}
        searchOpen={searchOpen}
        onToggleSearch={() => setSearchOpen((open) => !open)}
        onClose={() => useCommentsUiStore.getState().close()}
      />

      <CommentFeed
        taskId={task.id}
        thread={thread}
        boardId={task.boardId}
        assignableMembers={boardMembers
          .filter((member) => member.isActive)
          .map((member) => ({
            id: member.userId,
            name: member.name,
            avatarUrl: member.avatarUrl,
          }))}
        currentUser={currentUser}
        search={search}
        actions={{
          onReply: handleReply,
          onEdit: handleEdit,
          onDelete: handleDelete,
          onResolve: handleResolve,
          onPin: handlePin,
          onAssign: handleAssign,
          onMarkUnread: () => undefined,
        }}
        pending={pending}
        onRetryPending={(key) => void retryPending(key)}
        onDeletePending={deletePending}
        onMarkRead={handleMarkRead}
      />

      {typers.length > 0 ? <TypingIndicator names={typers.map((item) => item.name)} /> : null}
      {canComment ? (
        <CommentComposer
          key={task.id}
          taskId={task.id}
          boardId={task.boardId}
          members={members}
          editing={editing}
          isSubmitting={createComment.isPending || updateComment.isPending}
          onCreate={handleCreate}
          onUpdate={handleUpdate}
          onCancelEdit={() => setEditing(null)}
          onTyping={notifyTyping}
        />
      ) : (
        <div className="border-t border-border/70 px-4 py-3 text-center text-[11px] text-muted-foreground">
          You have view-only access to this board.
        </div>
      )}
    </div>
  );
}
