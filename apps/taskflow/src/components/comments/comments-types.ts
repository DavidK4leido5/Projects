import type { CreateCommentInput, TaskComment } from "@/types/collab";

export interface PendingCommentState {
  key: string;
  comment: TaskComment;
  input: CreateCommentInput;
  status: "sending" | "error";
}

export interface CommentComposerSubmit {
  bodyHtml: string;
  plainText: string;
  parentId?: string;
  mentionIds: string[];
  attachments: CreateCommentInput["attachments"];
  mode: "comment" | "post";
  title?: string;
}
