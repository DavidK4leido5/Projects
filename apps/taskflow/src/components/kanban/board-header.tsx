import { useState, type ReactNode } from "react";
import { ChevronDown, Pencil, Share2, Trash2, Users } from "lucide-react";
import { cn } from "@/lib/utils";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { TintedIconTile } from "@/components/shared/tinted-icon-tile";
import { Button, buttonVariants } from "@/components/ui/button";
import { BoardMembersDialog } from "@/components/members";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { getBoardTaskTotal } from "@/lib/board-utils";
import { getBoardIcon } from "@/lib/icon-map";
import { isPersonalBoard, type Board } from "@/types/board";
import type { Member } from "@/types/task";
import type { BoardMenuAction, BoardView } from "./types";

type ViewPreset = "all" | "mine" | "week" | "urgent";

interface BoardHeaderProps {
  board: Board;
  /** Actual board members, not the workspace user directory. */
  members?: Member[];
  view: BoardView;
  onViewChange: (view: BoardView) => void;
  /** INTEGRATION: wire to the board settings mutations (rename, icon, duplicate, archive). */
  onBoardAction: (action: BoardMenuAction) => void;
  /** INTEGRATION: wire to the share/invite flow. */
  onShare: () => void;
  /** INTEGRATION: filter presets; replace with persisted user views when available. */
  onViewPreset?: (preset: ViewPreset) => void;
  /** Board settings and destructive actions. */
  canManageBoard: boolean;
  /** Board member management contains write controls. */
  canManageMembers: boolean;
  actions?: ReactNode;
}

export function BoardHeader({
  board,
  members,
  view,
  onViewChange,
  onBoardAction,
  onShare,
  onViewPreset,
  canManageBoard,
  canManageMembers,
  actions,
}: BoardHeaderProps) {
  const [membersOpen, setMembersOpen] = useState(false);
  const Icon = getBoardIcon(board.icon);
  const taskTotal = getBoardTaskTotal(board);
  const kindLabel = board.kind.charAt(0).toUpperCase() + board.kind.slice(1);
  const isPersonal = isPersonalBoard(board);
  const memberList = members ?? board.members;
  // The board record's memberCount is a server snapshot; the live member query
  // is what optimistic add/remove updates, so prefer its length when provided.
  const memberCount = members ? memberList.length : (board.memberCount ?? memberList.length);

  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-3">
        <TintedIconTile icon={Icon} tint={board.tint} size="lg" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-0.5">
            {canManageBoard ? (
              <DropdownMenu>
                <DropdownMenuTrigger
                  className="group flex min-w-0 items-center gap-1 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
                  aria-label="Board options"
                >
                  <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
                    {board.name}
                  </h1>
                  <ChevronDown
                    className="size-4 shrink-0 text-muted-foreground transition-transform group-data-popup-open:rotate-180"
                    aria-hidden="true"
                  />
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="w-48">
                  <DropdownMenuItem onClick={() => onBoardAction("rename")}>
                    <Pencil className="size-3.5" /> Rename board
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onBoardAction("change-icon")}>
                    Change icon
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => onBoardAction("duplicate")}>
                    Duplicate board
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={() => onBoardAction("archive")}>
                    <Trash2 className="size-3.5" /> Archive board
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            ) : (
              <h1 className="truncate text-xl leading-tight font-semibold tracking-tight">
                {board.name}
              </h1>
            )}
          </div>
          <p className="truncate text-[11px] text-muted-foreground">
            {isPersonal ? "Personal board · Private" : kindLabel + " board"} · {taskTotal}{" "}
            {taskTotal === 1 ? "task" : "tasks"}
            {isPersonal ? null : ` · ${memberCount} ${memberCount === 1 ? "member" : "members"}`}
          </p>
        </div>
        {isPersonal ? null : <AvatarGroup members={memberList} max={4} className="max-sm:hidden" />}
        {!isPersonal && canManageMembers ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-1.5 text-[11px] text-muted-foreground"
            aria-label={`Manage board members for ${board.name}`}
            aria-haspopup="dialog"
            onClick={() => setMembersOpen(true)}
          >
            <Users className="size-3.5" aria-hidden="true" />
            <span className="tabular-nums">{memberCount}</span>
          </Button>
        ) : null}
        {isPersonal ? null : (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onShare}
            className="text-muted-foreground"
          >
            <Share2 className="size-3.5" aria-hidden="true" />
            Share
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Tabs value={view} onValueChange={(value) => onViewChange(value as BoardView)}>
            <TabsList variant="line" className="h-8 gap-3">
              <TabsTrigger value="board" className="px-0.5 text-[13px] font-medium">
                Board
              </TabsTrigger>
              <TabsTrigger value="list" className="px-0.5 text-[13px] font-medium">
                List
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <DropdownMenu>
            <DropdownMenuTrigger
              className={cn(
                buttonVariants({ variant: "outline", size: "sm" }),
                "gap-1 text-muted-foreground",
              )}
            >
              Views
              <ChevronDown className="size-3" aria-hidden="true" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-44">
              <DropdownMenuLabel>Saved views</DropdownMenuLabel>
              <DropdownMenuItem onClick={() => onViewPreset?.("all")}>All tasks</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onViewPreset?.("mine")}>My tasks</DropdownMenuItem>
              <DropdownMenuItem onClick={() => onViewPreset?.("week")}>
                Due this week
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onViewPreset?.("urgent")}>
                Urgent only
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        {actions}
      </div>
      {isPersonal ? null : (
        <BoardMembersDialog
          boardId={board.id}
          boardName={board.name}
          open={membersOpen}
          onOpenChange={setMembersOpen}
          canManage={canManageMembers}
        />
      )}
    </div>
  );
}
