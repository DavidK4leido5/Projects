import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useParams, useRouter } from "@/lib/navigation";
import { LayoutGrid, SearchX } from "lucide-react";
import { toast } from "sonner";
import { BoardHeader } from "@/components/kanban/board-header";
import { BoardSkeleton } from "@/components/kanban/board-skeleton";
import { BoardToolbar } from "@/components/kanban/board-toolbar";
import { filterTasks, hasActiveFilters, sortTasks } from "@/components/kanban/filters";
import { ListView } from "@/components/kanban/list-view";
import { MobileBoard, MobileToolbar } from "@/components/kanban/mobile-board";
import {
  EMPTY_BOARD_FILTERS,
  type BoardMenuAction,
  type BoardView,
  type NewTaskValues,
  type TaskChanges,
} from "@/components/kanban/types";
import { EmptyState } from "@/components/shared/empty-state";
import { useMediaQuery } from "@/hooks/use-media-query";
import { usePermissions } from "@/hooks/use-permissions";
import { useTaskMutations, useTaskOverlays } from "@/hooks/use-task-mutations";
import { ACTIONS } from "@/permissions/policy";
import { useDeleteTask, useUpdateBoard, useWorkspace } from "@/hooks/use-workspace";
import {
  parseBoardViewParams,
  pruneBoardViewParams,
  serializeBoardViewParams,
  useBoardViewParams,
  type BoardViewParams,
} from "@/lib/board-view-params";
import { useAppStore, selectBoardView } from "@/stores/app-store";
import { useSessionUserId } from "@/stores/session-store";
import { boardMembersQueryOptions } from "@/lib/query-keys";
import { isPersonalBoard } from "@/types/board";
import type { Member, Task, TaskStatus } from "@/types/task";
import { useSearchDraft } from "@/components/boards/use-search-draft";

const KanbanBoard = lazy(() =>
  import("@/components/kanban/kanban-board").then((module) => ({ default: module.KanbanBoard })),
);
const NewTaskForm = lazy(() =>
  import("@/components/kanban/new-task-form").then((module) => ({
    default: module.NewTaskForm,
  })),
);
const TaskActionsDrawer = lazy(() =>
  import("@/components/kanban/task-actions-drawer").then((module) => ({
    default: module.TaskActionsDrawer,
  })),
);

/** Direct-import prefetchers: warm the modal chunk on hover/focus intent. */
const prefetchNewTaskForm = (): void => {
  void import("@/components/kanban/new-task-form");
};
const prefetchTaskActionsDrawer = (): void => {
  void import("@/components/kanban/task-actions-drawer");
};

type ViewPreset = "all" | "mine" | "week" | "urgent";

export default function BoardPage() {
  const params = useParams<{ boardId: string }>();
  const boardId = params.boardId;
  // Remount on board change so mobile column, drawer and form state reset.
  return <BoardView key={boardId} boardId={boardId} />;
}

function BoardView({ boardId }: { boardId: string }) {
  const router = useRouter();
  const navigate = useNavigate();
  const location = useLocation();
  const { boards, tasks: workspaceTasks, labels, currentUser } = useWorkspace();
  const userId = useSessionUserId();
  const board = boards.find((item) => item.id === boardId);
  const isPersonal = board ? isPersonalBoard(board) : false;
  // Member-facing controls must use board membership, not the workspace user
  // directory. The assignee picker already reads this query; the filter panel
  // and create-task form now share the same board-scoped list.
  const boardMembersQuery = useQuery({
    ...boardMembersQueryOptions(boardId, userId),
    enabled: Boolean(board) && !isPersonal,
  });
  const boardMembers = useMemo<Member[]>(() => {
    if (isPersonal) return [currentUser];
    const members = new Map<string, Member>();
    for (const membership of boardMembersQuery.data ?? []) {
      if (!membership.isActive) continue;
      members.set(membership.userId, {
        id: membership.userId,
        name: membership.name,
        email: membership.email,
        avatarUrl: membership.avatarUrl,
        role: membership.role,
      });
    }
    if (!members.has(currentUser.id)) members.set(currentUser.id, currentUser);
    return [...members.values()];
  }, [boardMembersQuery.data, currentUser, isPersonal]);
  const boardTasks = useMemo(
    () => workspaceTasks.filter((task) => task.boardId === boardId),
    [boardId, workspaceTasks],
  );
  const tasksWithOverlays = useTaskOverlays(boardTasks, boardMembers);

  const { params: urlParams } = useBoardViewParams();
  const [routeSearchParams, setSearchParams] = useSearchParams();
  // Merge against the live URL, not a render snapshot: a debounced search
  // commit and a quick view/filter click must not clobber each other.
  const setParams = useCallback(
    (next: Partial<BoardViewParams>) => {
      const current = new URLSearchParams(window.location.search);
      setSearchParams(serializeBoardViewParams({ ...parseBoardViewParams(current), ...next }), {
        replace: true,
      });
    },
    [setSearchParams],
  );
  const hasViewParam = routeSearchParams.has("view");
  const storedView = useAppStore(selectBoardView(boardId));
  const currentView: BoardView = hasViewParam ? urlParams.view : (storedView ?? urlParams.view);
  const search = useSearchDraft(urlParams.search, (value) => setParams({ search: value }));

  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("backlog");
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>("todo");
  const [actionsTaskId, setActionsTaskId] = useState<string | null>(null);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  const { can } = usePermissions();
  const canCreateTask = can(ACTIONS.taskCreate, { boardId });
  const newTaskRequested = routeSearchParams.get("newTask") === "1";
  const showNewTask = canCreateTask && (newTaskOpen || newTaskRequested);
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

  const { moveTask, patchTask, setAssignees, createTaskWithDetails } = useTaskMutations();
  const deleteTask = useDeleteTask();
  const updateBoard = useUpdateBoard();

  // Stale deep-link filters: drop member/label ids that no longer exist.
  const pruneContext = useMemo(
    () => ({
      memberIds: boardMembers.map((member) => member.id),
      labelIds: labels.map((label) => label.id),
    }),
    [boardMembers, labels],
  );
  const prunedParams = useMemo(
    () => pruneBoardViewParams(urlParams, pruneContext),
    [pruneContext, urlParams],
  );
  useEffect(() => {
    if (prunedParams !== urlParams) setParams({ filters: prunedParams.filters });
  }, [prunedParams, setParams, urlParams]);

  const visibleTasks = useMemo(
    () =>
      sortTasks(
        filterTasks(tasksWithOverlays, urlParams.filters, urlParams.search),
        urlParams.sort,
      ),
    [tasksWithOverlays, urlParams.filters, urlParams.search, urlParams.sort],
  );
  const isFiltered = hasActiveFilters(urlParams.filters, urlParams.search);
  const showEmptyResults = visibleTasks.length === 0 && isFiltered;
  const actionsTask = actionsTaskId
    ? (tasksWithOverlays.find((task) => task.id === actionsTaskId) ?? null)
    : null;
  // Carry the board's filters into the task route so browser Back (and the
  // task page's own back link) restores the same view.
  const boardHref = `/boards/${boardId}${location.search}`;

  function changeView(next: BoardView) {
    setParams({ view: next });
    useAppStore.getState().setBoardView(boardId, next);
  }

  function resetFilters() {
    search.commit("");
    setParams({ filters: { ...EMPTY_BOARD_FILTERS } });
  }

  function applyPreset(preset: ViewPreset) {
    if (preset === "all") {
      search.commit("");
      setParams({ filters: { ...EMPTY_BOARD_FILTERS } });
      return;
    }
    if (preset === "mine") {
      search.commit("");
      setParams({ filters: { ...EMPTY_BOARD_FILTERS, assignees: [currentUser.id] } });
      return;
    }
    if (preset === "week") {
      search.commit("");
      setParams({ filters: { ...EMPTY_BOARD_FILTERS, due: "week" } });
      return;
    }
    search.commit("");
    setParams({ filters: { ...EMPTY_BOARD_FILTERS, priorities: ["urgent"] } });
  }

  function openNewTask(status?: TaskStatus) {
    if (!canCreateTask) return;
    prefetchNewTaskForm();
    setNewTaskStatus(status ?? "todo");
    setNewTaskOpen(true);
  }

  function handleNewTaskOpenChange(open: boolean) {
    setNewTaskOpen(open);
    if (open) return;
    const next = new URLSearchParams(window.location.search);
    if (!next.has("newTask")) return;
    next.delete("newTask");
    setSearchParams(next, { replace: true });
  }

  function handleCreateTask(values: NewTaskValues) {
    if (!canCreateTask) return;
    // Fire-and-forget: the hook inserts the optimistic task row, rolls back
    // and toasts on failure. The form has already closed by the time the
    // request resolves.
    createTaskWithDetails.mutate(
      {
        boardId,
        title: values.title,
        subtitle: values.subtitle,
        description: values.description,
        status: values.status,
        priority: values.priority,
        taskType: values.taskType,
        pullRequestUrl: values.pullRequestUrl,
        dueAt: values.dueDate || null,
        labelIds: values.labelIds,
        assigneeIds: values.assigneeIds,
        checklistLabels: values.checklist
          .map((item) => item.label.trim())
          .filter((label) => label.length > 0),
      },
      { onSuccess: () => toast.success("Task created") },
    );
  }

  function handleMoveTask(taskId: string, status: TaskStatus, index: number) {
    const task = tasksWithOverlays.find((item) => item.id === taskId);
    if (!task || !canMoveTask(task)) return;
    if (task.status === status) return;
    moveTask(taskId, status, index);
  }

  function handleUpdateTask(taskId: string, changes: TaskChanges) {
    if (changes.status) moveTask(taskId, changes.status);
    if (changes.priority) {
      patchTask(taskId, { priority: changes.priority }, { priority: changes.priority });
    }
    if (changes.assigneeIds) setAssignees(taskId, changes.assigneeIds);
  }

  function openTaskActions(task: Task) {
    if (canUpdateTask(task)) {
      prefetchTaskActionsDrawer();
      setActionsTaskId(task.id);
      return;
    }
    navigate(`/boards/${boardId}/tasks/${task.id}`, { state: { boardHref } });
  }

  function handleDeleteTask(taskId: string) {
    if (!canDeleteTask) return;
    // The drawer closes itself and the card disappears optimistically; the
    // hook owns rollback and the single error toast.
    deleteTask.mutate(taskId, { onSuccess: () => toast.success("Task deleted") });
  }

  function handleBoardAction(action: BoardMenuAction) {
    if (!canManageBoard) return;
    if (action === "archive") {
      // Leave immediately; the optimistic workspace cache drops the board and
      // the hook rolls back + toasts if the request fails.
      void updateBoard.mutateAsync({ id: boardId, input: { archived: true } }).then(
        () => toast.success("Board archived"),
        () => undefined,
      );
      router.push("/boards");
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

  function handleSearchChange(next: string) {
    if (next === "") {
      search.commit("");
      return;
    }
    search.setValue(next);
  }

  function handleColumnSort(nextSort: "priority" | "due") {
    setParams({ sort: nextSort });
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
          urlParams.search
            ? `Nothing matches "${urlParams.search}". Try a different search or clear the filters.`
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
        boardId={boardId}
        board={board}
        currentUser={currentUser}
        isPersonal={isPersonal}
        view={currentView}
        onViewChange={changeView}
        search={search.value}
        onSearchChange={handleSearchChange}
        filters={urlParams.filters}
        onFiltersChange={(filters) => setParams({ filters })}
        members={boardMembers}
        labels={labels}
        canManageMembers={!isPersonal && canManageMembers}
      />

      <div className="hidden min-h-0 flex-1 flex-col gap-3 lg:flex">
        <BoardHeader
          board={board}
          members={boardMembers}
          view={currentView}
          onViewChange={changeView}
          onBoardAction={handleBoardAction}
          onShare={handleShare}
          onViewPreset={applyPreset}
          canManageBoard={canManageBoard}
          canManageMembers={!isPersonal && canManageMembers}
          actions={
            <BoardToolbar
              boardId={boardId}
              currentUser={currentUser}
              isPersonal={isPersonal}
              search={search.value}
              onSearchChange={handleSearchChange}
              filters={urlParams.filters}
              onFiltersChange={(filters) => setParams({ filters })}
              sort={urlParams.sort}
              onSortChange={(sort) => setParams({ sort })}
              group={urlParams.group}
              onGroupChange={(group) => setParams({ group })}
              members={boardMembers}
              labels={labels}
              onNewTask={canCreateTask ? () => openNewTask() : undefined}
              onNewTaskIntent={prefetchNewTaskForm}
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
                  onNewTaskIntent={prefetchNewTaskForm}
                  onActions={openTaskActions}
                  onActionsIntent={prefetchTaskActionsDrawer}
                  boardHref={boardHref}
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
                group={urlParams.group}
                onActions={openTaskActions}
                onActionsIntent={prefetchTaskActionsDrawer}
                boardHref={boardHref}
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
              onActionsIntent={prefetchTaskActionsDrawer}
              onNewTask={canCreateTask ? openNewTask : undefined}
              onNewTaskIntent={prefetchNewTaskForm}
              boardHref={boardHref}
            />
          ) : (
            <ListView
              tasks={visibleTasks}
              boardId={boardId}
              group={urlParams.group}
              onActions={openTaskActions}
              onActionsIntent={prefetchTaskActionsDrawer}
              boardHref={boardHref}
            />
          )
        ) : null}
      </div>

      {showNewTask ? (
        <Suspense fallback={null}>
          <NewTaskForm
            open
            onOpenChange={handleNewTaskOpenChange}
            defaultStatus={newTaskRequested ? "todo" : newTaskStatus}
            boardId={boardId}
            members={boardMembers}
            currentUser={currentUser}
            canAssignOthers={canAssignOthers}
            labels={labels}
            onCreateTask={handleCreateTask}
          />
        </Suspense>
      ) : null}

      {actionsTask ? (
        <Suspense fallback={null}>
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
        </Suspense>
      ) : null}
    </div>
  );
}
