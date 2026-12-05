import { useMemo, useState, useTransition } from "react";
import { LayoutGrid, LayoutList, Plus, SearchX } from "lucide-react";
import { toast } from "sonner";
import { useCreateBoard, useDeleteBoard, useUpdateBoard } from "@/hooks/use-workspace";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { getBoardTaskTotal } from "@/lib/board-utils";
import { daysUntil } from "@/lib/task-utils";
import { cn } from "@/lib/utils";
import { BOARD_KINDS, type Board, type BoardKind } from "@/types/board";
import type { Member, Task } from "@/types/task";
import { BoardCard, BoardRow, CreateBoardCard } from "./board-card";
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
  boards: Board[];
  tasks: Task[];
  currentUser: Member;
  openNewOnLoad: boolean;
}

const GRID_CLASS = "grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3";

export function BoardsPage({ boards, tasks, currentUser, openNewOnLoad }: BoardsPageProps) {
  const [filter, setFilter] = useState<BoardFilter>("all");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<BoardSort>("updated");
  const [view, setView] = useState<BoardView>("grid");
  const { can, isUser } = usePermissions();
  const canCreateBoard = can(ACTIONS.boardCreate);
  // USER accounts can only create personal boards; admins and project managers create any kind.
  const allowedBoardKinds: BoardKind[] = isUser ? ["personal"] : [...BOARD_KINDS];
  const [newBoardOpen, setNewBoardOpen] = useState(openNewOnLoad && canCreateBoard);
  const [isTransitioning, startTransition] = useTransition();

  const createBoard = useCreateBoard();
  const updateBoard = useUpdateBoard();
  const deleteBoard = useDeleteBoard();

  const pendingBoardId = updateBoard.isPending
    ? updateBoard.variables?.id
    : deleteBoard.isPending
      ? deleteBoard.variables
      : undefined;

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
  const showNoResults = !hasNoBoards && filteredBoards.length === 0;

  function handleFilterChange(next: BoardFilter) {
    startTransition(() => setFilter(next));
  }

  function handleSearchChange(next: string) {
    startTransition(() => setSearch(next));
  }

  function handleSortChange(next: BoardSort) {
    startTransition(() => setSort(next));
  }

  function handleClearFilters() {
    startTransition(() => {
      setFilter("all");
      setSearch("");
    });
  }

  function handlePinToggle(boardId: string) {
    const board = boards.find((item) => item.id === boardId);
    if (!board) return;
    updateBoard.mutate(
      { id: boardId, input: { pinned: !board.pinned } },
      { onError: () => toast.error("Could not update the board") },
    );
  }

  function handleRename(boardId: string, name: string) {
    updateBoard.mutate(
      { id: boardId, input: { name } },
      { onError: () => toast.error("Could not rename the board") },
    );
  }

  function handleToggleArchive(boardId: string) {
    const board = boards.find((item) => item.id === boardId);
    if (!board) return;
    const nextArchived = !board.archived;
    updateBoard.mutate(
      { id: boardId, input: { archived: nextArchived } },
      {
        onSuccess: () => {
          if (nextArchived) {
            toast.success("Board archived", {
              description: board.name,
              action: {
                label: "Undo",
                onClick: () =>
                  updateBoard.mutate(
                    { id: boardId, input: { archived: false } },
                    { onError: () => toast.error("Could not restore the board") },
                  ),
              },
            });
          } else {
            toast.success("Board restored", { description: board.name });
          }
        },
        onError: () => toast.error("Could not update the board"),
      },
    );
  }

  function handleDelete(boardId: string) {
    const board = boards.find((item) => item.id === boardId);
    if (!board) return;
    deleteBoard.mutate(boardId, {
      onSuccess: () => toast.success("Board deleted", { description: board.name }),
      onError: () => toast.error("Could not delete the board"),
    });
  }

  async function handleCreateBoard(input: NewBoardInput) {
    try {
      await createBoard.mutateAsync({
        name: input.name,
        description: input.description,
        kind: isUser ? "personal" : input.kind,
        tint: input.tint,
        icon: input.icon,
      });
      setFilter("all");
      setSearch("");
      setSort("updated");
      toast.success("Board created", { description: input.name });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the board");
      throw error;
    }
  }

  const newBoardButton = canCreateBoard ? (
    <Button
      type="button"
      onClick={() => setNewBoardOpen(true)}
      disabled={createBoard.isPending}
      className="h-11 gap-1.5 bg-foreground px-3.5 text-background hover:bg-foreground/90 sm:h-8"
    >
      <Plus className="size-3.5" aria-hidden="true" />
      New board
    </Button>
  ) : null;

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
          onSearchChange={handleSearchChange}
          sort={sort}
          onSortChange={handleSortChange}
        />

        <section
          aria-label="Boards list"
          aria-busy={isTransitioning || pendingBoardId !== undefined}
          className="min-w-0"
        >
          {hasNoBoards ? (
            <EmptyState
              icon={LayoutGrid}
              title="No boards yet"
              description={
                isUser
                  ? "Personal boards are private to you. Create one to plan your own tasks, or open a board a project manager shared with you."
                  : "Boards keep related tasks, owners, and progress in one place. Create the first one to get started."
              }
              actionLabel={canCreateBoard ? "Create a board" : undefined}
              onAction={canCreateBoard ? () => setNewBoardOpen(true) : undefined}
            />
          ) : showNoResults ? (
            <EmptyState
              icon={SearchX}
              title={
                filter === "archived"
                  ? "Nothing archived"
                  : filter === "personal"
                    ? "No personal boards yet"
                    : "No boards match"
              }
              description={
                filter === "archived"
                  ? "Archived boards stay here until you restore or delete them."
                  : filter === "personal"
                    ? "Personal boards are private to the owner and never show up for anyone else."
                    : "Try a different search, or clear the filters to see the whole library."
              }
              actionLabel={
                filter === "personal" && canCreateBoard
                  ? "Create a board"
                  : isFiltering
                    ? "Clear filters"
                    : undefined
              }
              onAction={
                filter === "personal" && canCreateBoard
                  ? () => setNewBoardOpen(true)
                  : isFiltering
                    ? handleClearFilters
                    : undefined
              }
            />
          ) : view === "grid" ? (
            <div className={GRID_CLASS}>
              {filteredBoards.map((board) => (
                <BoardCard
                  key={board.id}
                  board={board}
                  pending={pendingBoardId === board.id}
                  canManage={can(ACTIONS.boardUpdate, { boardId: board.id })}
                  onPinToggle={handlePinToggle}
                  onRename={handleRename}
                  onToggleArchive={handleToggleArchive}
                  onDelete={handleDelete}
                />
              ))}
              {filter === "archived" || !canCreateBoard ? null : (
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
                    pending={pendingBoardId === board.id}
                    className={cn(index > 0 && "border-t border-border/60")}
                    canManage={can(ACTIONS.boardUpdate, { boardId: board.id })}
                    onPinToggle={handlePinToggle}
                    onToggleArchive={handleToggleArchive}
                    onDelete={handleDelete}
                  />
                ))}
              </div>
              {filter === "archived" || !canCreateBoard ? null : (
                <CreateBoardCard variant="list" onClick={() => setNewBoardOpen(true)} />
              )}
            </>
          )}
        </section>
      </div>

      {canCreateBoard ? (
        <NewBoardForm
          open={newBoardOpen}
          onOpenChange={setNewBoardOpen}
          currentUser={currentUser}
          pending={createBoard.isPending}
          allowedKinds={allowedBoardKinds}
          onCreateBoard={handleCreateBoard}
        />
      ) : null}
    </div>
  );
}
