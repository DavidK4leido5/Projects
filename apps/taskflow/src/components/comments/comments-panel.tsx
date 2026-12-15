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
import { useAppStore } from "@/stores/app-store";
import type { CreateCommentInput, TaskComment, UpdateCommentInput } from "@/types/collab";
import type { Member, Task } from "@/types/task";
import { CommentsHeader } from "./comments-header";
import { CommentFeed } from "./comment-feed";
import { CommentComposer } from "./comment-composer";
import { TypingIndicator, useTypingPresence } from "./typing-indicator";

export function CommentsPanel({ task }: { task: Task }) {
  const thread = useTaskThread(task.id);
  const boardMembers = useBoardMembers(task.boardId);
  const mentionMembers: Member[] = boardMembers
    .filter((member) => member.isActive)
    .map((member) => ({
      id: member.userId,
      name: member.name,
      email: member.email,
      avatarUrl: member.avatarUrl,
      role: member.role,
    }));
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

  const setReplyTo = useAppStore((state) => state.setReplyTo);
  const clearReply = useAppStore((state) => state.clearReply);
  const search = useAppStore((state) => state.comments.search);

  const [searchOpen, setSearchOpen] = useState(false);
  const [editing, setEditing] = useState<TaskComment | null>(null);

  const handleMarkRead = useCallback(
    (lastCommentId?: string) => {
      markTaskRead.mutate({ taskId: task.id, lastCommentId });
    },
    [markTaskRead, task.id],
  );

  function handleCreate(input: CreateCommentInput) {
    if (!canComment) return;
    // The composer has already cleared itself. The hook inserts an optimistic
    // comment, reconciles on success, and owns the single failure toast.
    createComment.mutate({ taskId: task.id, input });
  }

  function handleUpdate(input: UpdateCommentInput) {
    const target = editing;
    if (!target) return;
    const resource = resourceFor(target);
    if (!can(ACTIONS.commentUpdateAny, resource) && !can(ACTIONS.commentUpdateOwn, resource)) {
      return;
    }
    // Close the editor without waiting; reopen it with the attempted text if
    // the cache rolls back so nothing typed is lost.
    setEditing(null);
    updateComment.mutate(
      { taskId: task.id, commentId: target.id, input },
      {
        onSuccess: () => toast.success("Comment updated"),
        onError: () => {
          setEditing({
            ...target,
            bodyHtml: input.bodyHtml ?? target.bodyHtml,
            plainText: input.plainText ?? target.plainText,
          });
        },
      },
    );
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
      { onSuccess: () => toast.success("Comment deleted") },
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
      { onSuccess: () => toast.success(assigneeId ? "Comment assigned" : "Comment unassigned") },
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
      { onSuccess: () => toast.success(comment.pinned ? "Comment unpinned" : "Comment pinned") },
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
        onClose={() => useAppStore.getState().closeComments()}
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
        onMarkRead={handleMarkRead}
      />

      {typers.length > 0 ? <TypingIndicator names={typers.map((item) => item.name)} /> : null}
      {canComment ? (
        <CommentComposer
          key={task.id}
          taskId={task.id}
          boardId={task.boardId}
          members={mentionMembers}
          editing={editing}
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
