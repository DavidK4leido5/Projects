import { lazy, Suspense, useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "@/lib/navigation";
import { LayoutGrid, SearchX } from "lucide-react";
import { toast } from "sonner";
import { BoardHeader } from "@/components/kanban/board-header";
import { BoardSkeleton } from "@/components/kanban/board-skeleton";
import { BoardToolbar } from "@/components/kanban/board-toolbar";
import { filterTasks, hasActiveFilters, sortTasks } from "@/components/kanban/filters";
import { mapTask, type WorkspaceData } from "@/lib/mappers";
import { ListView } from "@/components/kanban/list-view";
import { MobileBoard, MobileFab, MobileToolbar } from "@/components/kanban/mobile-board";
import { NewTaskForm } from "@/components/kanban/new-task-form";
import { TaskActionsDrawer } from "@/components/kanban/task-actions-drawer";
import {
  EMPTY_BOARD_FILTERS,
  type BoardFilters,
  type BoardMenuAction,
  type BoardView,
  type GroupKey,
  type NewTaskValues,
  type SortKey,
  type TaskChanges,
} from "@/components/kanban/types";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
import {
  useAddChecklistItem,
  useCreateTask,
  useDeleteTask,
  useSetTaskAssignees,
  useSetTaskLabels,
  useUpdateBoard,
  useUpdateTask,
  useWorkspace,
  workspaceKey,
} from "@/hooks/use-workspace";
import { isPersonalBoard } from "@/types/board";
import type { Task, TaskStatus } from "@/types/task";

const KanbanBoard = lazy(() =>
  import("@/components/kanban/kanban-board").then((module) => ({ default: module.KanbanBoard })),
);

interface PendingMove {
  taskId: string;
  status: TaskStatus;
  index: number;
}

function applyPendingMove(tasks: Task[], move: PendingMove | null): Task[] {
  if (!move) return tasks;
  const task = tasks.find((item) => item.id === move.taskId);
  if (!task || task.status === move.status) return tasks;

  const rest = tasks.filter((item) => item.id !== move.taskId);
  const destination = rest.filter((item) => item.status === move.status);
  const moved: Task = { ...task, status: move.status };
  const insertAt = Math.max(0, Math.min(move.index, destination.length));

  if (insertAt >= destination.length) {
    const last = destination[destination.length - 1];
    if (!last) return [...rest, moved];
    const lastIndex = rest.findIndex((item) => item.id === last.id);
    return [...rest.slice(0, lastIndex + 1), moved, ...rest.slice(lastIndex + 1)];
  }

  const anchor = destination[insertAt];
  if (!anchor) return [...rest, moved];
  const anchorIndex = rest.findIndex((item) => item.id === anchor.id);
  return [...rest.slice(0, anchorIndex), moved, ...rest.slice(anchorIndex)];
}

export default function BoardPage() {
  const params = useParams<{ boardId: string }>();
  const router = useRouter();
  const boardId = params.boardId;
  const { boards, tasks: workspaceTasks, labels, members, currentUser } = useWorkspace();
  const board = boards.find((item) => item.id === boardId);
  const isPersonal = board ? isPersonalBoard(board) : false;
  // Personal boards have a single owner, so every member-facing control only
  // ever receives the current user. Collaborative boards keep the full list.
  const boardMembers = isPersonal ? [currentUser] : members;
  const boardTasks = useMemo(
    () => workspaceTasks.filter((task) => task.boardId === boardId),
    [boardId, workspaceTasks],
  );

  const [view, setView] = useState<BoardView | null>(null);
  const [filters, setFilters] = useState<BoardFilters>(EMPTY_BOARD_FILTERS);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("default");
  const [group, setGroup] = useState<GroupKey>("status");
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("backlog");
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>("todo");
  const [actionsTaskId, setActionsTaskId] = useState<string | null>(null);
  const [pendingMove, setPendingMove] = useState<PendingMove | null>(null);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const queryClient = useQueryClient();
  const { can } = usePermissions();
  const canCreateTask = can(ACTIONS.taskCreate, { boardId });
  const canDeleteTask = can(ACTIONS.taskDelete, { boardId });
  const canManageBoard = can(ACTIONS.boardUpdate, { boardId });
  const canManageMembers = can(ACTIONS.boardMembersManage, { boardId });
  const canAssignOthers = can(ACTIONS.taskAssignOthers, { boardId });
  const canUpdateTask = (task: { assignees: { id: string }[] }) =>
    can(ACTIONS.taskUpdate, {
      boardId,
      changedFields: ["status"],
      isAssignee: task.assignees.some((assignee) => assignee.id === currentUser.id),
    });
  const canMoveTask = (task: { assignees: { id: string }[] }) =>
    can(ACTIONS.taskMove, {
      boardId,
      isAssignee: task.assignees.some((assignee) => assignee.id === currentUser.id),
    });

  const createTask = useCreateTask();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const addChecklistItem = useAddChecklistItem();
  const setTaskLabels = useSetTaskLabels();
  const setTaskAssignees = useSetTaskAssignees();
  const updateBoard = useUpdateBoard();

  const currentView: BoardView = view ?? "board";
  const movedTasks = useMemo(
    () => applyPendingMove(boardTasks, pendingMove),
    [boardTasks, pendingMove],
  );
  const visibleTasks = useMemo(
    () => sortTasks(filterTasks(movedTasks, filters, search), sort),
    [filters, movedTasks, search, sort],
  );
  const isFiltered = hasActiveFilters(filters, search);
  const showEmptyResults = visibleTasks.length === 0 && isFiltered;
  const actionsTask = actionsTaskId
    ? (movedTasks.find((task) => task.id === actionsTaskId) ?? null)
    : null;

  function resetFilters() {
    setFilters({ ...EMPTY_BOARD_FILTERS });
    setSearch("");
  }

  function openNewTask(status?: TaskStatus) {
    if (!canCreateTask) return;
    setNewTaskStatus(status ?? "todo");
    setNewTaskOpen(true);
  }

  async function handleCreateTask(values: NewTaskValues) {
    if (!canCreateTask) return;
    try {
      const { task: created } = await createTask.mutateAsync({
        boardId,
        title: values.title,
        subtitle: values.subtitle,
        description: values.description,
        status: values.status,
        priority: values.priority,
        taskType: values.taskType,
        pullRequestUrl: values.pullRequestUrl || undefined,
        dueAt: values.dueDate ? values.dueDate + "T12:00:00.000Z" : null,
      });

      const memberMap = new Map(members.map((member) => [member.id, member]));
      const createdTask = mapTask(created, memberMap);
      queryClient.setQueryData<WorkspaceData>([...workspaceKey, currentUser.id], (current) =>
        current
          ? {
              ...current,
              tasks: [...current.tasks.filter((task) => task.id !== createdTask.id), createdTask],
            }
          : current,
      );

      for (const item of values.checklist) {
        await addChecklistItem.mutateAsync({ taskId: created.id, label: item.label });
      }
      if (values.labelIds.length > 0) {
        await setTaskLabels.mutateAsync({ taskId: created.id, labelIds: values.labelIds });
      }
      if (values.assigneeIds.length > 0) {
        await setTaskAssignees.mutateAsync({ taskId: created.id, userIds: values.assigneeIds });
      }

      toast.success("Task created");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the task");
    }
  }

  function handleMoveTask(taskId: string, status: TaskStatus, index: number) {
    const task = movedTasks.find((item) => item.id === taskId);
    if (!task || !canMoveTask(task)) return;
    setPendingMove({ taskId, status, index });
    updateTask.mutate(
      { id: taskId, input: { status } },
      {
        onError: (error) => {
          setPendingMove(null);
          toast.error(error instanceof Error ? error.message : "Could not move the task");
        },
        onSuccess: async () => {
          // Keep the optimistic move until the refreshed workspace actually
          // contains the new status, otherwise the card briefly snaps back.
          await queryClient.invalidateQueries({ queryKey: workspaceKey });
          setPendingMove(null);
        },
      },
    );
  }

  function handleUpdateTask(taskId: string, changes: TaskChanges) {
    if (changes.status) {
      updateTask.mutate(
        { id: taskId, input: { status: changes.status } },
        { onError: () => toast.error("Could not update the task") },
      );
    }
    if (changes.priority) {
      updateTask.mutate(
        { id: taskId, input: { priority: changes.priority } },
        { onError: () => toast.error("Could not update the task") },
      );
    }
    if (changes.assigneeIds) {
      setTaskAssignees.mutate(
        { taskId, userIds: changes.assigneeIds },
        { onError: () => toast.error("Could not update assignees") },
      );
    }
  }

  function openTaskActions(task: Task) {
    if (canUpdateTask(task)) {
      setActionsTaskId(task.id);
      return;
    }
    router.push(`/boards/${boardId}/tasks/${task.id}`);
  }

  function handleDeleteTask(taskId: string) {
    if (!canDeleteTask) return;
    deleteTask.mutate(taskId, {
      onSuccess: () => toast.success("Task deleted"),
      onError: () => toast.error("Could not delete the task"),
    });
  }

  function handleBoardAction(action: BoardMenuAction) {
    if (!canManageBoard) return;
    if (action === "archive") {
      updateBoard.mutate(
        { id: boardId, input: { archived: true } },
        {
          onSuccess: () => {
            toast.success("Board archived");
            router.push("/boards");
          },
          onError: () => toast.error("Could not archive the board"),
        },
      );
      return;
    }
    toast.info("That board setting is not wired up yet");
  }

  async function handleShare() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Board link copied");
    } catch {
      toast.error("Could not copy the board link");
    }
  }

  function handleViewPreset(preset: "all" | "mine" | "week" | "urgent") {
    if (preset === "all") {
      resetFilters();
      return;
    }
    if (preset === "mine") {
      setFilters({ ...EMPTY_BOARD_FILTERS, assignees: [currentUser.id] });
      setSearch("");
      return;
    }
    if (preset === "week") {
      setFilters({ ...EMPTY_BOARD_FILTERS, due: "week" });
      setSearch("");
      return;
    }
    setFilters({ ...EMPTY_BOARD_FILTERS, priorities: ["urgent"] });
    setSearch("");
  }

  function handleColumnSort(nextSort: "priority" | "due") {
    setSort(nextSort);
  }

  if (!board) {
    return (
      <div className="flex flex-1 items-center justify-center py-12">
        <EmptyState
          icon={LayoutGrid}
          title="Board not found"
          description="This board may have been archived, or the link is out of date."
          actionLabel="Back to boards"
          onAction={() => router.push("/boards")}
          className="w-full max-w-sm"
        />
      </div>
    );
  }

  const emptyState = (
    <div className="flex flex-1 items-center justify-center py-10">
      <EmptyState
        icon={SearchX}
        title="No tasks match"
        description={
          search
            ? `Nothing matches "${search}". Try a different search or clear the filters.`
            : "No tasks match the current filters. Clear them to see the whole board."
        }
        actionLabel="Clear filters"
        onAction={resetFilters}
        className="w-full max-w-sm"
      />
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3 lg:h-full">
      <MobileToolbar
        board={board}
        view={currentView}
        onViewChange={setView}
        search={search}
        onSearchChange={setSearch}
        filters={filters}
        onFiltersChange={setFilters}
        members={boardMembers}
        labels={labels}
      />

      <div className="hidden min-h-0 flex-1 flex-col gap-3 lg:flex">
        <BoardHeader
          board={board}
          view={currentView}
          onViewChange={setView}
          onBoardAction={handleBoardAction}
          onShare={handleShare}
          onViewPreset={handleViewPreset}
          canManageBoard={canManageBoard}
          canManageMembers={!isPersonal && canManageMembers}
          actions={
            <BoardToolbar
              search={search}
              onSearchChange={setSearch}
              filters={filters}
              onFiltersChange={setFilters}
              sort={sort}
              onSortChange={setSort}
              group={group}
              onGroupChange={setGroup}
              members={boardMembers}
              labels={labels}
              onNewTask={canCreateTask ? () => openNewTask() : undefined}
              canCreate={canCreateTask}
            />
          }
        />

        {isDesktop ? (
          currentView === "board" ? (
            showEmptyResults ? (
              <div className="flex min-h-0 flex-1 flex-col">{emptyState}</div>
            ) : (
              <Suspense fallback={<BoardSkeleton />}>
                <KanbanBoard
                  boardId={boardId}
                  tasks={visibleTasks}
                  onMoveTask={handleMoveTask}
                  onNewTask={openNewTask}
                  onActions={openTaskActions}
                  onSort={handleColumnSort}
                  canQuickAdd={canCreateTask}
                  canDragTask={(task) => canMoveTask(task)}
                />
              </Suspense>
            )
          ) : showEmptyResults ? (
            <div className="flex min-h-0 flex-1 flex-col">{emptyState}</div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto pr-1">
              <ListView
                tasks={visibleTasks}
                boardId={boardId}
                group={group}
                onActions={openTaskActions}
              />
            </div>
          )
        ) : null}
      </div>

      <div className="flex flex-col gap-3 pb-6 lg:hidden">
        {!isDesktop ? (
          showEmptyResults ? (
            emptyState
          ) : currentView === "board" ? (
            <MobileBoard
              boardId={boardId}
              tasks={visibleTasks}
              activeStatus={mobileStatus}
              onActiveStatusChange={setMobileStatus}
              onActions={openTaskActions}
              onNewTask={canCreateTask ? openNewTask : undefined}
            />
          ) : (
            <ListView
              tasks={visibleTasks}
              boardId={boardId}
              group={group}
              onActions={openTaskActions}
            />
          )
        ) : null}
      </div>

      {canCreateTask ? <MobileFab onClick={() => openNewTask(mobileStatus)} /> : null}

      {canCreateTask ? (
        <NewTaskForm
          open={newTaskOpen}
          onOpenChange={setNewTaskOpen}
          defaultStatus={newTaskStatus}
          boardId={boardId}
          members={boardMembers}
          currentUser={currentUser}
          canAssignOthers={canAssignOthers}
          labels={labels}
          onCreateTask={handleCreateTask}
        />
      ) : null}

      {actionsTask ? (
        <TaskActionsDrawer
          task={actionsTask}
          boardId={boardId}
          open
          currentUser={currentUser}
          canDeleteTask={canDeleteTask}
          canAssignOthers={canAssignOthers}
          onOpenChange={(open) => {
            if (!open) setActionsTaskId(null);
          }}
          onUpdateTask={handleUpdateTask}
          onDeleteTask={handleDeleteTask}
        />
      ) : null}
    </div>
  );
}
