import { Link } from "@/components/shared/app-link";
import { useState } from "react";
import {
  Archive,
  ArchiveRestore,
  ArrowUpRight,
  LayoutGrid,
  Lock,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Plus,
  Trash2,
} from "lucide-react";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { SegmentedBar } from "@/components/shared/segmented-bar";
import { TintedIconTile } from "@/components/shared/tinted-icon-tile";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { getBoardInProgress, getBoardTaskTotal } from "@/lib/board-utils";
import { getBoardIcon } from "@/lib/icon-map";
import { isTempId } from "@/lib/optimistic";
import { cn } from "@/lib/utils";
import { isPersonalBoard, type Board } from "@/types/board";
import { BOARD_KIND_LABEL, formatUpdatedAgo } from "./board-display";

interface BoardActionsProps {
  board: Board;
  onPinToggle?: (boardId: string) => void;
  onRenameRequest?: () => void;
  onToggleArchive?: (boardId: string) => void;
  onDelete?: (boardId: string) => void;
}

function BoardActionsMenu({
  board,
  onPinToggle,
  onRenameRequest,
  onToggleArchive,
  onDelete,
}: BoardActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="max-sm:size-11 -mr-1 -mt-1 text-muted-foreground hover:text-foreground aria-expanded:bg-muted"
            aria-label={"Actions for " + board.name}
          />
        }
      >
        <MoreHorizontal className="size-4" aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44">
        <DropdownMenuItem className="text-[13px]" onClick={() => onPinToggle?.(board.id)}>
          {board.pinned ? (
            <PinOff className="size-3.5" aria-hidden="true" />
          ) : (
            <Pin className="size-3.5" aria-hidden="true" />
          )}
          {board.pinned ? "Unpin board" : "Pin board"}
        </DropdownMenuItem>
        {onRenameRequest ? (
          <DropdownMenuItem className="text-[13px]" onClick={onRenameRequest}>
            <Pencil className="size-3.5" aria-hidden="true" />
            Rename
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-[13px]" onClick={() => onToggleArchive?.(board.id)}>
          {board.archived ? (
            <ArchiveRestore className="size-3.5" aria-hidden="true" />
          ) : (
            <Archive className="size-3.5" aria-hidden="true" />
          )}
          {board.archived ? "Restore board" : "Archive board"}
        </DropdownMenuItem>
        <DropdownMenuItem
          variant="destructive"
          className="text-[13px]"
          onClick={() => onDelete?.(board.id)}
        >
          <Trash2 className="size-3.5" aria-hidden="true" />
          Delete
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ChecklistProgress({ board, className }: { board: Board; className?: string }) {
  return (
    <div
      role="progressbar"
      aria-label={board.name + " checklist progress"}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={board.progress}
      className={cn("h-1 w-full overflow-hidden rounded-full bg-muted", className)}
    >
      <div
        className="h-full rounded-full bg-foreground transition-[width] duration-300"
        style={{ width: board.progress + "%" }}
      />
    </div>
  );
}

interface BoardCardProps {
  board: Board;
  interactive?: boolean;
  /** Board settings/actions require board:update permission. */
  canManage?: boolean;
  onPinToggle?: (boardId: string) => void;
  onRename?: (boardId: string, name: string) => void;
  onToggleArchive?: (boardId: string) => void;
  onDelete?: (boardId: string) => void;
}

export function BoardCard({
  board,
  interactive = true,
  canManage = true,
  onPinToggle,
  onRename,
  onToggleArchive,
  onDelete,
}: BoardCardProps) {
  const [renaming, setRenaming] = useState(false);
  const [draftName, setDraftName] = useState(board.name);
  const totalTasks = getBoardTaskTotal(board);
  const inProgress = getBoardInProgress(board);
  const href = "/boards/" + board.id;
  const description = board.description?.trim() || "No description yet.";
  const isPersonal = isPersonalBoard(board);
  const creating = isTempId(board.id);
  const canOpen = interactive && !creating;

  function commitRename() {
    const next = draftName.trim();
    if (next && next !== board.name) onRename?.(board.id, next);
    setRenaming(false);
  }

  function cancelRename() {
    setDraftName(board.name);
    setRenaming(false);
  }

  return (
    <article
      className={cn(
        "group/card relative flex h-full flex-col rounded-xl border border-border/80 bg-card p-4 transition-[transform,border-color,box-shadow] duration-150",
        interactive &&
          "hover:-translate-y-px hover:border-foreground/15 hover:shadow-[0_1px_2px_rgba(15,15,15,0.04),0_10px_24px_-18px_rgba(15,15,15,0.25)] active:translate-y-0 active:scale-[0.997]",
      )}
    >
      {canOpen ? (
        <Link
          href={href}
          aria-label={"Open " + board.name}
          className="absolute inset-0 z-0 rounded-xl focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background focus-visible:outline-none"
        />
      ) : null}

      <div className="pointer-events-none relative z-10 flex h-full flex-col">
        <header className="flex items-start gap-2.5">
          <TintedIconTile icon={getBoardIcon(board.icon)} tint={board.tint} />
          <div className="min-w-0 flex-1 pt-0.5">
            {renaming ? (
              <div className="pointer-events-auto -my-1 mr-1">
                <Input
                  autoFocus
                  value={draftName}
                  onChange={(event) => setDraftName(event.target.value)}
                  onBlur={commitRename}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitRename();
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      cancelRename();
                    }
                  }}
                  maxLength={48}
                  aria-label="Board name"
                  className="h-6 px-1.5 text-[13px] font-medium md:text-[13px]"
                />
              </div>
            ) : (
              <h3 className="truncate text-[13px] leading-5 font-medium text-foreground">
                {board.name}
              </h3>
            )}
            <p className="mt-0.5 flex items-center gap-1.5 text-[11px] leading-4 text-muted-foreground">
              <span>
                {isPersonal ? "Personal · Private" : BOARD_KIND_LABEL[board.kind] + " board"}
              </span>
              {board.archived ? (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Archived</span>
                </>
              ) : null}
            </p>
          </div>
          {canOpen && canManage ? (
            <div className="pointer-events-auto">
              <BoardActionsMenu
                board={board}
                onPinToggle={onPinToggle}
                onRenameRequest={
                  onRename
                    ? () => {
                        setDraftName(board.name);
                        setRenaming(true);
                      }
                    : undefined
                }
                onToggleArchive={onToggleArchive}
                onDelete={onDelete}
              />
            </div>
          ) : null}
        </header>

        <p className="mt-3 line-clamp-2 min-h-[46px] rounded-lg bg-muted/60 px-2.5 py-2 text-[11px] leading-[1.55] text-muted-foreground">
          {description}
        </p>

        <div className="mt-3">
          <SegmentedBar counts={board.taskCounts} />
          <p className="mt-1.5 text-[11px] tabular-nums text-muted-foreground">
            {totalTasks} {totalTasks === 1 ? "task" : "tasks"} · {inProgress} in progress
          </p>
        </div>

        <div className="mt-3">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-muted-foreground">Checklist progress</span>
            <span className="font-medium tabular-nums text-foreground">{board.progress}%</span>
          </div>
          <ChecklistProgress board={board} className="mt-1.5" />
        </div>

        <div className="mt-auto flex items-center gap-2 pt-3.5">
          {isPersonal ? (
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] text-muted-foreground">
              <Lock className="size-3" aria-hidden="true" />
              Only you
            </span>
          ) : (
            <AvatarGroup members={board.members} max={3} />
          )}
          <span className="truncate text-[11px] text-muted-foreground">
            Updated {formatUpdatedAgo(board.updatedAt)}
          </span>
        </div>

        <footer className="mt-3 flex items-center justify-between gap-2 border-t border-border/60 pt-2.5">
          {board.pinned ? (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Pin className="size-3 -rotate-45" aria-hidden="true" />
              Pinned
            </span>
          ) : (
            <span aria-hidden="true" />
          )}
          {creating ? (
            <span className="inline-flex h-7 items-center rounded-full bg-muted px-3 text-[11px] font-medium text-muted-foreground">
              Saving…
            </span>
          ) : interactive ? (
            <Link
              href={href}
              className="pointer-events-auto inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-medium text-foreground transition-colors hover:border-foreground/20 hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 focus-visible:outline-none max-sm:h-11"
            >
              Open
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </Link>
          ) : (
            <span className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-background px-3 text-[11px] font-medium text-foreground">
              Open
              <ArrowUpRight className="size-3" aria-hidden="true" />
            </span>
          )}
        </footer>
      </div>
    </article>
  );
}

interface BoardRowProps {
  board: Board;
  className?: string;
  canManage?: boolean;
  onPinToggle?: (boardId: string) => void;
  onToggleArchive?: (boardId: string) => void;
  onDelete?: (boardId: string) => void;
}

export function BoardRow({
  board,
  className,
  canManage = true,
  onPinToggle,
  onToggleArchive,
  onDelete,
}: BoardRowProps) {
  const totalTasks = getBoardTaskTotal(board);
  const inProgress = getBoardInProgress(board);
  const href = "/boards/" + board.id;
  const isPersonal = isPersonalBoard(board);
  const creating = isTempId(board.id);

  return (
    <div
      className={cn(
        "group/row relative flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/30 sm:px-4",
        className,
      )}
    >
      {creating ? null : (
        <Link
          href={href}
          aria-label={"Open " + board.name}
          className="absolute inset-0 z-0 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset focus-visible:outline-none"
        />
      )}
      <div className="pointer-events-none relative z-10 flex min-w-0 flex-1 items-center gap-3">
        <TintedIconTile icon={getBoardIcon(board.icon)} tint={board.tint} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <h3 className="truncate text-[13px] leading-5 font-medium text-foreground">
              {board.name}
            </h3>
            {board.pinned ? (
              <Pin
                className="size-3 shrink-0 -rotate-45 text-muted-foreground"
                aria-hidden="true"
              />
            ) : null}
          </div>
          <p className="mt-0.5 flex min-w-0 items-center gap-1.5 overflow-hidden text-[11px] text-muted-foreground">
            <span className="shrink-0 whitespace-nowrap">
              {isPersonal ? "Personal · Private" : BOARD_KIND_LABEL[board.kind]}
            </span>
            <span aria-hidden="true">·</span>
            <span className="shrink-0 whitespace-nowrap tabular-nums">
              {totalTasks} {totalTasks === 1 ? "task" : "tasks"}
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden shrink-0 whitespace-nowrap tabular-nums sm:inline">
              {inProgress} in progress
            </span>
            <span className="hidden sm:inline" aria-hidden="true">
              ·
            </span>
            <span className="hidden truncate sm:inline">
              {creating ? "Saving…" : `Updated ${formatUpdatedAgo(board.updatedAt)}`}
            </span>
          </p>
        </div>
        <div className="hidden w-28 shrink-0 md:block">
          <div className="flex items-center justify-between text-[10px] text-muted-foreground">
            <span>Checklist</span>
            <span className="tabular-nums">{board.progress}%</span>
          </div>
          <ChecklistProgress board={board} className="mt-1" />
        </div>
        <span className="w-9 shrink-0 text-right text-[11px] font-medium tabular-nums text-foreground md:hidden">
          {board.progress}%
        </span>
        {isPersonal ? null : (
          <AvatarGroup members={board.members} max={3} className="hidden shrink-0 lg:flex" />
        )}
        {canManage && !creating ? (
          <div className="pointer-events-auto">
            <BoardActionsMenu
              board={board}
              onPinToggle={onPinToggle}
              onToggleArchive={onToggleArchive}
              onDelete={onDelete}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function CreateBoardCard({
  onClick,
  onIntent,
  variant = "grid",
}: {
  onClick: () => void;
  /** Prefetches the new-board form chunk on hover/focus. */
  onIntent?: () => void;
  variant?: "grid" | "list";
}) {
  if (variant === "list") {
    return (
      <button
        type="button"
        onClick={onClick}
        onPointerEnter={onIntent}
        onFocus={onIntent}
        className="group mt-2 flex w-full items-center gap-3 rounded-xl border border-dashed border-border px-3 py-3 text-left transition-colors hover:border-foreground/25 hover:bg-muted/30 active:scale-[0.997] sm:px-4"
      >
        <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-background group-hover:text-foreground">
          <Plus className="size-3.5" aria-hidden="true" />
        </span>
        <span className="text-[13px] font-medium text-foreground">Create new board</span>
        <span className="ml-auto text-[11px] text-muted-foreground">Start from scratch</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      className="group flex h-full min-h-[240px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-border px-4 py-8 text-center transition-colors hover:border-foreground/25 hover:bg-muted/30 active:scale-[0.997]"
    >
      <span className="flex size-9 items-center justify-center rounded-lg bg-muted text-muted-foreground transition-colors group-hover:bg-background group-hover:text-foreground">
        <Plus className="size-4" aria-hidden="true" />
      </span>
      <span className="text-[13px] font-medium text-foreground">Create new board</span>
      <span className="max-w-[190px] text-[11px] leading-relaxed text-muted-foreground">
        Start from scratch or reuse a template
      </span>
    </button>
  );
}

export function BoardCardSkeleton() {
  return (
    <div className="flex h-full flex-col rounded-xl border border-border/80 bg-card p-4">
      <div className="flex items-start gap-2.5">
        <div className="size-8 shrink-0 animate-pulse rounded-lg bg-muted" />
        <div className="flex-1 space-y-1.5 pt-1">
          <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
          <div className="h-2.5 w-1/3 animate-pulse rounded bg-muted" />
        </div>
      </div>
      <div className="mt-3 h-[46px] animate-pulse rounded-lg bg-muted/70" />
      <div className="mt-3 h-1.5 w-full animate-pulse rounded-full bg-muted" />
      <div className="mt-1.5 h-2.5 w-2/5 animate-pulse rounded bg-muted" />
      <div className="mt-3 h-2.5 w-1/3 animate-pulse rounded bg-muted" />
      <div className="mt-1.5 h-1 w-full animate-pulse rounded-full bg-muted" />
      <div className="mt-auto flex items-center justify-between pt-4">
        <div className="h-6 w-24 animate-pulse rounded-full bg-muted" />
        <div className="h-6 w-16 animate-pulse rounded-full bg-muted" />
      </div>
    </div>
  );
}

export function BoardRowSkeleton({ className }: { className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 px-3 py-3 sm:px-4", className)}>
      <div className="size-7 shrink-0 animate-pulse rounded-lg bg-muted" />
      <div className="flex-1 space-y-1.5">
        <div className="h-3 w-1/3 animate-pulse rounded bg-muted" />
        <div className="h-2.5 w-1/2 animate-pulse rounded bg-muted" />
      </div>
      <div className="hidden h-1 w-28 shrink-0 animate-pulse rounded-full bg-muted md:block" />
      <div className="h-6 w-9 shrink-0 animate-pulse rounded-full bg-muted" />
    </div>
  );
}

export function EmptyBoardIcon() {
  return <LayoutGrid className="size-4" aria-hidden="true" />;
}
