import { Paperclip, RotateCcw } from "lucide-react";
import type { AttachmentDescriptor } from "@/lib/collab-api";
import { toast } from "sonner";
import { AttachmentGrid } from "@/components/attachments/attachment-grid";
import { AttachmentUploader } from "@/components/attachments/attachment-uploader";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  isOptimisticId,
  useAddTaskAttachment,
  useDeleteAttachment,
  useTaskAttachments,
} from "@/hooks/use-collab";
import { useWorkspace } from "@/hooks/use-workspace";
import type { Attachment } from "@/types/collab";
import type { Task } from "@/types/task";

/** Local fallback while the attachment query resolves; the rest of the task renders immediately. */
export function TaskAttachmentsSkeleton() {
  return (
    <section aria-busy="true" aria-label="Loading attachments" className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <Skeleton className="h-4 w-24" />
        <Skeleton className="h-6 w-16 rounded-md" />
      </div>
      <div className="mt-2.5 grid grid-cols-2 gap-2 sm:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Skeleton key={index} className="h-20 rounded-lg" />
        ))}
      </div>
    </section>
  );
}

/** Local error boundary fallback: attachments failing never blanks the task page. */
export function TaskAttachmentsBoundaryFallback() {
  return (
    <section
      role="alert"
      aria-label="Attachments unavailable"
      className="flex flex-col items-start gap-2 rounded-lg border border-border/70 px-3 py-3"
    >
      <p className="text-[12px] font-medium">Could not load attachments.</p>
      <p className="text-[11px] text-muted-foreground">The rest of the task is still available.</p>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => window.location.reload()}
        className="h-7 gap-1.5 text-[11px]"
      >
        <RotateCcw className="size-3" aria-hidden="true" />
        Retry
      </Button>
    </section>
  );
}

interface TaskAttachmentsProps {
  task: Task;
  boardId: string;
  /** False hides upload and remove controls; files stay readable. */
  canEdit?: boolean;
}

export function TaskAttachments({ task, boardId, canEdit = true }: TaskAttachmentsProps) {
  const attachments = useTaskAttachments(task.id);
  const { currentUser } = useWorkspace();
  const addAttachment = useAddTaskAttachment();
  const deleteAttachment = useDeleteAttachment();

  const canDelete = (attachment: Attachment) =>
    canEdit && (attachment.uploadedBy === currentUser.id || currentUser.role === "ADMIN");
  // A temp row has no server id yet, so hide its delete affordance until the
  // create request reconciles it (the hook exports the client-only prefix).
  const canRemoveAttachment = (attachment: Attachment) =>
    canDelete(attachment) && !isOptimisticId(attachment.id);

  function handleUploaded(descriptors: AttachmentDescriptor[]) {
    if (!canEdit) return;
    // Every file is already uploaded, so start each create immediately: all
    // optimistic tiles appear at once. The uploader never waits on these.
    const requests = descriptors.map((descriptor) =>
      addAttachment.mutateAsync({ taskId: task.id, descriptor }),
    );
    void Promise.allSettled(requests).then((results) => {
      if (results.every((result) => result.status === "fulfilled")) {
        toast.success(descriptors.length === 1 ? "Attachment added" : "Attachments added");
      }
    });
  }

  function handleRemove(attachment: Attachment) {
    if (!canDelete(attachment) || isOptimisticId(attachment.id)) return;
    deleteAttachment.mutate(
      { taskId: task.id, attachmentId: attachment.id },
      { onSuccess: () => toast.success("Attachment deleted") },
    );
  }

  return (
    <section aria-labelledby="attachments-heading" className="min-w-0">
      <div className="flex items-center justify-between gap-2">
        <h2
          id="attachments-heading"
          className="flex items-center gap-1.5 text-[13px] font-semibold tracking-tight"
        >
          Attachments
          {attachments.length > 0 ? (
            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-muted-foreground">
              {attachments.length}
            </span>
          ) : null}
        </h2>
        {canEdit && attachments.length > 0 ? (
          <AttachmentUploader
            boardId={boardId}
            taskId={task.id}
            onUploaded={handleUploaded}
            compact
            label="Add attachment"
          />
        ) : null}
      </div>

      <div className="mt-2.5">
        {attachments.length > 0 ? (
          <AttachmentGrid
            attachments={attachments}
            onRemove={handleRemove}
            canRemove={canRemoveAttachment}
          />
        ) : canEdit ? (
          <AttachmentUploader
            boardId={boardId}
            taskId={task.id}
            onUploaded={handleUploaded}
            label="Add task attachment"
          />
        ) : (
          <p className="text-[12px] text-muted-foreground">No attachments.</p>
        )}
      </div>

      {attachments.length === 0 && canEdit ? (
        <p className="mt-1.5 flex items-center gap-1 text-[10px] text-muted-foreground/80">
          <Paperclip className="size-3" aria-hidden="true" />
          Screenshots, specs, and files that belong to this task.
        </p>
      ) : null}
    </section>
  );
}
