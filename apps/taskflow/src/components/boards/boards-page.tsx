import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, LayoutList, Plus, SearchX } from "lucide-react";
import { toast } from "sonner";
import { taskflowApi } from "@/lib/api";
import { syncStore } from "@/lib/data-store";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EMPTY_STATUS_COUNTS, getBoardTaskTotal } from "@/lib/board-utils";
import { daysUntil } from "@/lib/task-utils";
import { cn } from "@/lib/utils";
import type { Board } from "@/types/board";
import type { Member, Task } from "@/types/task";
import {
  BoardCard,
  BoardCardSkeleton,
  BoardRow,
  BoardRowSkeleton,
  CreateBoardCard,
} from "./board-card";
import {
  filterAndSortBoards,
  getFilterCount,
  type BoardFilter,
  type BoardSort,
  type BoardView,
} from "./board-display";
import { BoardsBrowseGroups } from "./browse-groups";
import { BoardsFilterBar } from "./filter-bar";
import { NewBoardForm, type NewBoardInput } from "./new-board-form";

interface BoardsPageProps {
  initialBoards: Board[];
  tasks: Task[];
  currentUser: Member;
  openNewOnLoad: boolean;
}

const GRID_CLASS = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";
const SKELETON_CARDS = 6;
const SKELETON_ROWS = 4;

export function BoardsPage({ initialBoards, tasks, currentUser, openNewOnLoad }: BoardsPageProps) {
  // INTEGRATION: initialBoards/tasks come from mock-data today. Swap the page props for a
  // cached data-layer read; keep the local state shape so optimistic updates still apply.
  const [boards, setBoards] = useState<Board[]>(initialBoards);
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<BoardSort>("updated");
  const [view, setView] = useState<BoardView>("grid");
  const [newBoardOpen, setNewBoardOpen] = useState(openNewOnLoad);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Simulated first data load so the skeleton state is real, not decorative.
    const timer = window.setTimeout(() => setIsLoading(false), 420);
    return () => window.clearTimeout(timer);
  }, []);

  const counts: Record<BoardFilter, number> = useMemo(
    () => ({
      all: getFilterCount(boards, "all"),
      pinned: getFilterCount(boards, "pinned"),
      personal: getFilterCount(boards, "personal"),
      team: getFilterCount(boards, "team"),
      projects: getFilterCount(boards, "projects"),
      archived: getFilterCount(boards, "archived"),
    }),
    [boards],
  );

  const totalTasks = useMemo(
    () => boards.reduce((sum, board) => sum + getBoardTaskTotal(board), 0),
    [boards],
  );

  const dueThisWeek = useMemo(() => {
    const boardIds = new Set(boards.map((board) => board.id));
    return tasks.reduce((count, task) => {
      if (!task.dueDate || task.status === "done" || !boardIds.has(task.boardId)) return count;
      const days = daysUntil(task.dueDate);
      return days !== null && days >= 0 && days <= 7 ? count + 1 : count;
    }, 0);
  }, [boards, tasks]);

  const summary =
    (boards.length === 1 ? "1 board" : boards.length + " boards") +
    " · " +
    (totalTasks === 1 ? "1 task" : totalTasks + " tasks") +
    " · " +
    dueThisWeek +
    " due this week";

  const filteredBoards = useMemo(
    () => filterAndSortBoards(boards, filter, search, sort),
    [boards, filter, search, sort],
  );

  const isFiltering = filter !== "all" || search.trim().length > 0;
  const hasNoBoards = boards.length === 0;
  const showNoResults = !isLoading && !hasNoBoards && filteredBoards.length === 0;

  function handleFilterChange(next: BoardFilter) {
    setFilter(next);
  }

  function handleClearFilters() {
    setFilter("all");
    setSearch("");
  }

  function handlePinToggle(boardId: string) {
    const board = boards.find((item) => item.id === boardId);
    if (!board) return;
    setBoards((current) =>
      current.map((item) => (item.id === boardId ? { ...item, pinned: !item.pinned } : item)),
    );
    void taskflowApi
      .updateBoard(boardId, { pinned: !board.pinned })
      .catch(() => toast.error("Could not update the board"));
  }

  function handleRename(boardId: string, name: string) {
    setBoards((current) =>
      current.map((board) => (board.id === boardId ? { ...board, name } : board)),
    );
    void taskflowApi
      .updateBoard(boardId, { name })
      .catch(() => toast.error("Could not rename the board"));
  }

  function handleToggleArchive(boardId: string) {
    const board = boards.find((item) => item.id === boardId);
    if (!board) return;
    const nextArchived = !board.archived;
    setBoards((current) =>
      current.map((item) => (item.id === boardId ? { ...item, archived: nextArchived } : item)),
    );
    void taskflowApi
      .updateBoard(boardId, { archived: nextArchived })
      .catch(() => toast.error("Could not update the board"));
    if (nextArchived) {
      toast.success("Board archived", {
        description: board.name,
        action: {
          label: "Undo",
          onClick: () => {
            setBoards((current) =>
              current.map((item) => (item.id === boardId ? { ...item, archived: false } : item)),
            );
            void taskflowApi
              .updateBoard(boardId, { archived: false })
              .catch(() => toast.error("Could not restore the board"));
          },
        },
      });
    } else {
      toast.success("Board restored", { description: board.name });
    }
  }

  function handleDelete(boardId: string) {
    const index = boards.findIndex((board) => board.id === boardId);
    const board = boards[index];
    if (!board) return;
    setBoards((current) => current.filter((item) => item.id !== boardId));
    void taskflowApi
      .deleteBoard(boardId)
      .then(() => toast.success("Board deleted", { description: board.name }))
      .catch(() => toast.error("Could not delete the board"));
  }

  async function handleCreateBoard(input: NewBoardInput) {
    try {
      const { board: created } = await taskflowApi.createBoard({
        name: input.name,
        description: input.description,
        kind: input.kind,
        tint: input.tint,
        icon: input.icon,
      });
      const board: Board = {
        id: created.id,
        name: created.name,
        description: created.description || undefined,
        kind: created.kind,
        icon: created.icon,
        tint: created.tint as Board["tint"],
        pinned: created.pinned,
        archived: created.archived,
        members: [currentUser],
        updatedAt: created.updatedAt,
        createdBy: created.createdBy,
        taskCounts: { ...EMPTY_STATUS_COUNTS },
        progress: 0,
      };
      setBoards((current) => [board, ...current]);
      setFilter("all");
      setSearch("");
      setSort("updated");
      toast.success("Board created", { description: board.name });
      void syncStore();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the board");
    }
  }

  const newBoardButton = (
    <Button
      type="button"
      onClick={() => setNewBoardOpen(true)}
      className="h-11 gap-1.5 bg-foreground px-3.5 text-background hover:bg-foreground/90 sm:h-8"
    >
      <Plus className="size-3.5" aria-hidden="true" />
      New board
    </Button>
  );

  return (
    <div className="mx-auto w-full max-w-[1320px] pb-8">
      <header className="flex flex-col gap-3 pb-5 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0">
          <h1 className="text-[22px] leading-tight font-semibold tracking-tight text-foreground">
            Boards
          </h1>
          <p className="mt-1 text-xs text-muted-foreground">{summary}</p>
        </div>
        <div className="flex items-center gap-2">
          <ToggleGroup
            value={[view]}
            onValueChange={(next) => {
              const value = next[0];
              if (value === "grid" || value === "list") setView(value);
            }}
            spacing={0}
            aria-label="Board layout"
            className="flex items-center gap-0 rounded-lg border border-border/80 bg-card p-0.5"
          >
            <ToggleGroupItem
              value="grid"
              aria-label="Grid view"
              className="h-11 w-11 rounded-md text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background hover:bg-muted aria-pressed:hover:bg-foreground/90 sm:h-7 sm:w-7"
            >
              <LayoutGrid className="size-3.5" aria-hidden="true" />
            </ToggleGroupItem>
            <ToggleGroupItem
              value="list"
              aria-label="List view"
              className="h-11 w-11 rounded-md text-muted-foreground aria-pressed:bg-foreground aria-pressed:text-background hover:bg-muted aria-pressed:hover:bg-foreground/90 sm:h-7 sm:w-7"
            >
              <LayoutList className="size-3.5" aria-hidden="true" />
            </ToggleGroupItem>
          </ToggleGroup>
          {newBoardButton}
        </div>
      </header>

      <div className="flex flex-col gap-4">
        <BoardsBrowseGroups filter={filter} counts={counts} onFilterChange={handleFilterChange} />

        <BoardsFilterBar
          filter={filter}
          counts={counts}
          onFilterChange={handleFilterChange}
          search={search}
          onSearchChange={setSearch}
          sort={sort}
          onSortChange={setSort}
        />

        <section aria-label="Boards list" className="min-w-0">
          {isLoading ? (
            view === "list" ? (
              <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                {Array.from({ length: SKELETON_ROWS }).map((_, index) => (
                  <BoardRowSkeleton
                    key={index}
                    className={index > 0 ? "border-t border-border/60" : undefined}
                  />
                ))}
              </div>
            ) : (
              <div className={GRID_CLASS}>
                {Array.from({ length: SKELETON_CARDS }).map((_, index) => (
                  <BoardCardSkeleton key={index} />
                ))}
              </div>
            )
          ) : hasNoBoards ? (
            <EmptyState
              icon={LayoutGrid}
              title="No boards yet"
              description="Boards keep related tasks, owners, and progress in one place. Create the first one to get started."
              actionLabel="Create a board"
              onAction={() => setNewBoardOpen(true)}
            />
          ) : showNoResults ? (
            <EmptyState
              icon={SearchX}
              title={filter === "archived" ? "Nothing archived" : "No boards match"}
              description={
                filter === "archived"
                  ? "Archived boards stay here until you restore or delete them."
                  : "Try a different search, or clear the filters to see the whole library."
              }
              actionLabel={isFiltering ? "Clear filters" : undefined}
              onAction={isFiltering ? handleClearFilters : undefined}
            />
          ) : view === "grid" ? (
            <div className={GRID_CLASS}>
              {filteredBoards.map((board) => (
                <BoardCard
                  key={board.id}
                  board={board}
                  onPinToggle={handlePinToggle}
                  onRename={handleRename}
                  onToggleArchive={handleToggleArchive}
                  onDelete={handleDelete}
                />
              ))}
              {filter === "archived" ? null : (
                <CreateBoardCard onClick={() => setNewBoardOpen(true)} />
              )}
            </div>
          ) : (
            <>
              <div className="overflow-hidden rounded-xl border border-border/80 bg-card">
                {filteredBoards.map((board, index) => (
                  <BoardRow
                    key={board.id}
                    board={board}
                    className={cn(index > 0 && "border-t border-border/60")}
                    onPinToggle={handlePinToggle}
                    onToggleArchive={handleToggleArchive}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
              {filter === "archived" ? null : (
                <CreateBoardCard variant="list" onClick={() => setNewBoardOpen(true)} />
              )}
            </>
          )}
        </section>
      </div>

      <NewBoardForm
        open={newBoardOpen}
        onOpenChange={setNewBoardOpen}
        currentUser={currentUser}
        onCreateBoard={handleCreateBoard}
      />
    </div>
  );
}
