import { useRef, useState } from "react";
import { Filter, LayoutGrid, List, Plus, Search, Users, X } from "lucide-react";
import { StatusIcon } from "@/components/shared/status-icon";
import { TintedIconTile } from "@/components/shared/tinted-icon-tile";
import { BoardMembersDialog } from "@/components/members";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMediaQuery } from "@/hooks/use-media-query";
import { getBoardTaskTotal } from "@/lib/board-utils";
import { getBoardIcon } from "@/lib/icon-map";
import { getTaskStatusLabel } from "@/lib/task-utils";
import { cn } from "@/lib/utils";
import { TASK_STATUSES } from "@/types/task";
import { isPersonalBoard, type Board } from "@/types/board";
import type { Member, Task, TaskLabel, TaskStatus } from "@/types/task";
import { FilterPanel } from "./filter-panel";
import { countActiveFilters } from "./filters";
import { TaskCard } from "./task-card";
import type { BoardFilters, BoardView } from "./types";

/**
 * The shell owns the mobile app bar (back, board name, command search, menu),
 * so this is a slim contextual strip with the board-specific controls.
 */
interface MobileToolbarProps {
  boardId: string;
  board: Board;
  currentUser: Member;
  isPersonal?: boolean;
  view: BoardView;
  onViewChange: (view: BoardView) => void;
  search: string;
  onSearchChange: (value: string) => void;
  filters: BoardFilters;
  onFiltersChange: (filters: BoardFilters) => void;
  members: Member[];
  labels: TaskLabel[];
  canManageMembers?: boolean;
}

export function MobileToolbar({
  boardId,
  board,
  currentUser,
  isPersonal = false,
  view,
  onViewChange,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  members,
  labels,
  canManageMembers = false,
}: MobileToolbarProps) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [filterOpen, setFilterOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const filterCount = countActiveFilters(filters);
  const Icon = getBoardIcon(board.icon);
  const taskTotal = getBoardTaskTotal(board);

  return (
    <div className="relative z-10 -mx-3 border-b border-border/60 bg-card/95 sm:-mx-4 lg:hidden">
      <div className="flex h-10 items-center gap-1 px-3 sm:px-4">
        <TintedIconTile icon={Icon} tint={board.tint} size="sm" />
        <p className="min-w-0 flex-1 truncate px-1 text-[11px] text-muted-foreground">
          {taskTotal} {taskTotal === 1 ? "task" : "tasks"} ·{" "}
          {isPersonalBoard(board) ? "Private" : members.length + " members"}
        </p>

        <div
          className="flex items-center gap-0.5 rounded-lg bg-muted p-0.5"
          role="group"
          aria-label="Board view"
        >
          <button
            type="button"
            aria-pressed={view === "board"}
            aria-label="Board view"
            onClick={() => onViewChange("board")}
            className={cn(
              "flex size-6 items-center justify-center rounded-md transition-colors",
              view === "board"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <LayoutGrid className="size-3.5" />
          </button>
          <button
            type="button"
            aria-pressed={view === "list"}
            aria-label="List view"
            onClick={() => onViewChange("list")}
            className={cn(
              "flex size-6 items-center justify-center rounded-md transition-colors",
              view === "list"
                ? "bg-background text-foreground shadow-xs"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <List className="size-3.5" />
          </button>
        </div>

        {!isPersonal && canManageMembers ? (
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-label={`Manage board members (${members.length})`}
            onClick={() => setMembersOpen(true)}
            className="text-muted-foreground"
          >
            <Users className="size-4" />
          </Button>
        ) : null}

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label={`Filter tasks${filterCount > 0 ? ` (${filterCount} active)` : ""}`}
          onClick={() => setFilterOpen(true)}
          className={cn(
            "relative text-muted-foreground",
            filterCount > 0 && "bg-muted text-foreground",
          )}
        >
          <Filter className="size-4" />
          {filterCount > 0 ? (
            <span className="absolute -top-0.5 -right-0.5 flex size-3.5 items-center justify-center rounded-full bg-foreground text-[8px] font-semibold text-background tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          aria-label="Search tasks"
          aria-expanded={searchOpen}
          onClick={() => setSearchOpen((open) => !open)}
          className={cn("text-muted-foreground", searchOpen && "bg-muted text-foreground")}
        >
          <Search className="size-4" />
        </Button>
      </div>

      {searchOpen ? (
        <div className="px-3 pb-2 sm:px-4">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              autoFocus
              type="search"
              value={search}
              onChange={(event) => onSearchChange(event.target.value)}
              placeholder="Search tasks"
              aria-label="Search tasks"
              className="h-8 bg-background pr-7 pl-7 text-[13px] [&::-webkit-search-cancel-button]:appearance-none"
            />
            {search ? (
              <button
                type="button"
                onClick={() => onSearchChange("")}
                aria-label="Clear search"
                className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground"
              >
                <X className="size-3.5" />
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      <Drawer open={filterOpen} onOpenChange={setFilterOpen} showSwipeHandle>
        <DrawerContent className="max-h-[85dvh]">
          <DrawerHeader className="px-4 pt-1 pb-2 text-left">
            <DrawerTitle className="text-[15px]">Filters</DrawerTitle>
          </DrawerHeader>
          <div className="flex-1 overflow-y-auto overscroll-contain px-4">
            <FilterPanel
              boardId={boardId}
              isPersonal={isPersonal}
              filters={filters}
              onChange={onFiltersChange}
              members={members}
              currentUser={currentUser}
              labels={labels}
            />
          </div>
          <div className="border-t border-border/60 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <Button type="button" className="w-full" onClick={() => setFilterOpen(false)}>
              Show results
            </Button>
          </div>
        </DrawerContent>
      </Drawer>

      <BoardMembersDialog
        boardId={boardId}
        boardName={board.name}
        open={membersOpen}
        onOpenChange={setMembersOpen}
        canManage
      />
    </div>
  );
}

interface MobileBoardProps {
  boardId: string;
  tasks: Task[];
  activeStatus: TaskStatus;
  onActiveStatusChange: (status: TaskStatus) => void;
  onActions: (task: Task) => void;
  onActionsIntent?: () => void;
  /** Opens the create-task modal. Omit when the user cannot create tasks. */
  onNewTask?: (status: TaskStatus) => void;
  onNewTaskIntent?: () => void;
  /** Board URL with filters, carried into task links so Back restores them. */
  boardHref?: string;
  className?: string;
}

export function MobileBoard({
  boardId,
  tasks,
  activeStatus,
  onActiveStatusChange,
  onActions,
  onActionsIntent,
  onNewTask,
  onNewTaskIntent,
  boardHref,
  className,
}: MobileBoardProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const prefersReducedMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const counts = Object.fromEntries(
    TASK_STATUSES.map((status) => [status, tasks.filter((task) => task.status === status).length]),
  ) as Record<TaskStatus, number>;

  function selectStatus(status: TaskStatus) {
    onActiveStatusChange(status);
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const index = TASK_STATUSES.indexOf(status);
    scroller.scrollTo({
      left: index * scroller.clientWidth,
      behavior: prefersReducedMotion ? "auto" : "smooth",
    });
  }

  function handleScroll() {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const index = Math.round(scroller.scrollLeft / Math.max(scroller.clientWidth, 1));
    const next = TASK_STATUSES[Math.min(Math.max(index, 0), TASK_STATUSES.length - 1)];
    if (next && next !== activeStatus) onActiveStatusChange(next);
  }

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <Tabs
        value={activeStatus}
        onValueChange={(value) => selectStatus(value as TaskStatus)}
        className="gap-0"
      >
        <TabsList className="flex h-auto w-full justify-start gap-1.5 overflow-x-auto bg-transparent p-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TASK_STATUSES.map((status) => (
            <TabsTrigger
              key={status}
              value={status}
              className="h-7 shrink-0 gap-1.5 rounded-full border border-border bg-background px-2.5 text-[11px] font-medium text-muted-foreground transition-colors data-active:border-foreground data-active:bg-foreground data-active:text-background"
            >
              <StatusIcon status={status} className="size-3" />
              {getTaskStatusLabel(status)}
              <span className="rounded-full bg-muted px-1 text-[10px] tabular-nums text-muted-foreground">
                {counts[status]}
              </span>
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        aria-label="Task columns"
      >
        {TASK_STATUSES.map((status) => {
          const statusTasks = tasks.filter((task) => task.status === status);
          return (
            <section
              key={status}
              className="w-full shrink-0 snap-start"
              aria-label={`${getTaskStatusLabel(status)} tasks`}
            >
              <div className="flex flex-col gap-2 pb-2">
                {statusTasks.length > 0 ? (
                  statusTasks.map((task) => (
                    <TaskCard
                      key={task.id}
                      task={task}
                      boardId={boardId}
                      onActions={onActions}
                      onActionsIntent={onActionsIntent}
                      boardHref={boardHref}
                    />
                  ))
                ) : onNewTask ? (
                  <button
                    type="button"
                    onClick={() => onNewTask(status)}
                    onPointerEnter={onNewTaskIntent}
                    onFocus={onNewTaskIntent}
                    className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-lg border border-dashed border-border text-[11px] font-medium text-muted-foreground transition-colors hover:border-foreground/25 hover:text-foreground"
                  >
                    <Plus className="size-4" aria-hidden="true" />
                    Add task
                  </button>
                ) : (
                  <p className="flex h-24 items-center justify-center rounded-lg border border-dashed border-border text-[11px] text-muted-foreground">
                    No tasks
                  </p>
                )}
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

export function MobileFab({
  onClick,
  onIntent,
}: {
  onClick: () => void;
  /** Prefetches the create-task modal chunk on hover/focus. */
  onIntent?: () => void;
}) {
  return (
    <Button
      type="button"
      onClick={onClick}
      onPointerEnter={onIntent}
      onFocus={onIntent}
      aria-label="New task"
      className="fixed right-4 bottom-[calc(3.5rem+env(safe-area-inset-bottom)+0.75rem)] z-40 size-[52px] rounded-full bg-neutral-900 p-0 text-white shadow-lg shadow-black/20 transition-transform hover:bg-neutral-800 active:scale-95 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200 lg:hidden"
    >
      <Plus className="size-5" aria-hidden="true" />
    </Button>
  );
}
