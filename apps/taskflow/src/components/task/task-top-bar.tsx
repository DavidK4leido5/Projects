import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Copy,
  Ellipsis,
  Link2,
  MessageSquare,
  Trash2,
} from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { StatusBadge } from "@/components/shared/status-badge";
import { StatusIcon } from "@/components/shared/status-icon";
import { getTaskStatusLabel } from "@/lib/task-utils";
import { tintStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";
import { TASK_STATUSES, type Task, type TaskStatus } from "@/types/task";
import type { Board } from "@/types/board";

export interface TaskSibling {
  id: string;
  title: string;
}

interface TaskTopBarProps {
  board: Board;
  task: Task;
  /** Board URL with filters, so Back restores the filtered board view. */
  boardHref?: string;
  previousTask: TaskSibling | null;
  nextTask: TaskSibling | null;
  onStatusChange: (status: TaskStatus) => void;
  onDuplicate: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  /** Omitted when the current board hides comment surfaces (personal boards). */
  onOpenComments?: () => void;
  commentCount?: number;
  canDuplicate?: boolean;
  canDelete?: boolean;
  canUpdateStatus?: boolean;
}

function TaskActionsMenu({
  align = "end",
  triggerClassName,
  onDuplicate,
  onCopyLink,
  onDelete,
  canDuplicate = true,
  canDelete = true,
}: {
  align?: "start" | "end";
  triggerClassName?: string;
  onDuplicate: () => void;
  onCopyLink: () => void;
  onDelete: () => void;
  canDuplicate?: boolean;
  canDelete?: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          buttonVariants({ variant: "ghost", size: "icon-sm" }),
          "text-muted-foreground",
          triggerClassName,
        )}
        aria-label="Task actions"
      >
        <Ellipsis className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align={align} className="min-w-40">
        {canDuplicate ? (
          <DropdownMenuItem onClick={onDuplicate}>
            <Copy aria-hidden="true" />
            Duplicate
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuItem onClick={onCopyLink}>
          <Link2 aria-hidden="true" />
          Copy link
        </DropdownMenuItem>
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem variant="destructive" onClick={onDelete}>
              <Trash2 aria-hidden="true" />
              Delete
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** Unread dot pinned to the comment icon; the ring keeps it legible on both themes. */
function UnreadCommentDot() {
  return (
    <span
      data-unread-indicator="true"
      aria-hidden="true"
      className="absolute -top-0.5 -right-0.5 size-2 rounded-full bg-primary ring-2 ring-background"
    />
  );
}

function TaskStatusSelect({
  status,
  onStatusChange,
  disabled,
}: {
  status: TaskStatus;
  onStatusChange: (status: TaskStatus) => void;
  disabled?: boolean;
}) {
  return (
    <Select
      value={status}
      disabled={disabled}
      onValueChange={(value) => {
        if (value) onStatusChange(value);
      }}
    >
      <SelectTrigger size="sm" aria-label="Change task status" className="min-w-[126px]">
        <SelectValue>
          {(value: TaskStatus) => (
            <span className="flex items-center gap-1.5">
              <StatusIcon status={value} className="size-3.5" />
              <span className="text-[12px] font-medium">{getTaskStatusLabel(value)}</span>
            </span>
          )}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="end" alignItemWithTrigger={false}>
        {TASK_STATUSES.map((stage) => (
          <SelectItem key={stage} value={stage}>
            <StatusIcon status={stage} className="size-3.5" />
            {getTaskStatusLabel(stage)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function TaskNavButton({
  direction,
  task,
  boardId,
  boardHref,
}: {
  direction: "previous" | "next";
  task: TaskSibling | null;
  boardId: string;
  boardHref?: string;
}) {
  const label = direction === "previous" ? "Previous task" : "Next task";
  const Icon = direction === "previous" ? ChevronLeft : ChevronRight;

  if (!task) {
    return (
      <Button variant="ghost" size="icon-sm" aria-label={label} disabled>
        <Icon className="size-4" aria-hidden="true" />
      </Button>
    );
  }

  return (
    <Link
      href={`/boards/${boardId}/tasks/${task.id}`}
      state={boardHref ? { boardHref } : undefined}
      aria-label={label}
      title={task.title}
      className={cn(buttonVariants({ variant: "ghost", size: "icon-sm" }), "text-muted-foreground")}
    >
      <Icon className="size-4" aria-hidden="true" />
    </Link>
  );
}

/**
 * Desktop action row and the mobile sticky app bar.
 *
 * INTEGRATION: the (app) shell owns the desktop top bar and its breadcrumbs, so
 * this row only renders a compact back link (no duplicate crumbs). On mobile the
 * shell hides its own top bar on task routes; this bar is the app bar. It uses
 * position: fixed rather than sticky because the shell content wrapper uses
 * overflow-x-hidden (a scroll container), which would pin sticky to a
 * non-scrolling ancestor while the body scrolls.
 */
export function TaskTopBar({
  board,
  task,
  boardHref,
  previousTask,
  nextTask,
  onStatusChange,
  onDuplicate,
  onCopyLink,
  onDelete,
  onOpenComments,
  commentCount,
  canDuplicate = true,
  canDelete = true,
  canUpdateStatus = true,
}: TaskTopBarProps) {
  const backHref = boardHref ?? `/boards/${board.id}`;
  const hasUnreadComments = task.hasUnreadComments === true;
  const commentLabel = `Open comments (${commentCount ?? 0}${hasUnreadComments ? ", unread" : ""})`;

  return (
    <>
      <header className="fixed inset-x-0 top-0 z-30 border-b border-border/60 bg-background/95 pt-[env(safe-area-inset-top)] backdrop-blur lg:hidden">
        <div className="flex h-12 items-center gap-1 px-1.5">
          <Link
            href={backHref}
            aria-label={`Back to ${board.name}`}
            className={cn(
              buttonVariants({ variant: "ghost", size: "icon-sm" }),
              "size-10 shrink-0 rounded-lg text-muted-foreground",
            )}
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
          </Link>
          <p className="min-w-0 flex-1 truncate text-[13px] font-medium">{task.title}</p>
          <StatusBadge status={task.status} className="shrink-0" />
          {onOpenComments ? (
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={commentLabel}
              className="size-10 rounded-lg text-muted-foreground"
              onClick={onOpenComments}
            >
              <span className="relative inline-flex shrink-0">
                <MessageSquare className="size-4" aria-hidden="true" />
                {hasUnreadComments ? <UnreadCommentDot /> : null}
              </span>
            </Button>
          ) : null}
          <TaskActionsMenu
            triggerClassName="size-10 rounded-lg"
            onDuplicate={onDuplicate}
            onCopyLink={onCopyLink}
            onDelete={onDelete}
            canDuplicate={canDuplicate}
            canDelete={canDelete}
          />
        </div>
      </header>

      <div className="hidden items-center justify-between gap-3 pt-1 lg:flex">
        <Link
          href={backHref}
          className="inline-flex min-w-0 items-center gap-1.5 rounded-md py-1 text-[12px] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          <ArrowLeft className="size-3.5 shrink-0" aria-hidden="true" />
          <span
            className={cn(
              "size-2 shrink-0 rounded-full",
              (tintStyles[board.tint] ?? tintStyles.violet).dot,
            )}
            aria-hidden="true"
          />
          <span className="truncate">{board.name}</span>
        </Link>
        <div className="flex shrink-0 items-center gap-1.5">
          <TaskStatusSelect
            status={task.status}
            onStatusChange={onStatusChange}
            disabled={!canUpdateStatus}
          />
          <Separator orientation="vertical" className="mx-1 h-4" />
          <div className="flex items-center gap-0.5">
            <TaskNavButton
              direction="previous"
              task={previousTask}
              boardId={board.id}
              boardHref={boardHref}
            />
            <TaskNavButton
              direction="next"
              task={nextTask}
              boardId={board.id}
              boardHref={boardHref}
            />
          </div>
          {onOpenComments ? (
            <Button
              variant="ghost"
              size="sm"
              aria-label={commentLabel}
              className="h-7 gap-1.5 px-2 text-[12px] text-muted-foreground"
              onClick={onOpenComments}
            >
              <span className="relative inline-flex shrink-0">
                <MessageSquare className="size-3.5" aria-hidden="true" />
                {hasUnreadComments ? <UnreadCommentDot /> : null}
              </span>
              Comments
              {(commentCount ?? 0) > 0 ? (
                <span className="rounded bg-muted px-1 text-[10px] tabular-nums">
                  {commentCount}
                </span>
              ) : null}
            </Button>
          ) : null}
          <TaskActionsMenu
            onDuplicate={onDuplicate}
            onCopyLink={onCopyLink}
            onDelete={onDelete}
            canDuplicate={canDuplicate}
            canDelete={canDelete}
          />
        </div>
      </div>
    </>
  );
}
