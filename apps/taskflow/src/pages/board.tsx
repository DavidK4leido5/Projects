import { lazy, Suspense, useMemo, useState } from "react";
import { useParams, useRouter } from "@/lib/navigation";
import { LayoutGrid, SearchX } from "lucide-react";
import { toast } from "sonner";
import { taskflowApi } from "@/lib/api";
import { BoardHeader } from "@/components/kanban/board-header";
import { BoardSkeleton } from "@/components/kanban/board-skeleton";
import { BoardToolbar } from "@/components/kanban/board-toolbar";
import { filterTasks, hasActiveFilters, sortTasks } from "@/components/kanban/filters";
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
import {
  getBoardById,
  getTasksForBoard,
  currentUser,
  labels as allLabels,
  members as allMembers,
  syncStore,
} from "@/lib/data-store";
import type { Task, TaskStatus } from "@/types/task";

const KanbanBoard = lazy(() =>
  import("@/components/kanban/kanban-board").then((module) => ({ default: module.KanbanBoard })),
);

function newId(prefix: string): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function BoardPage() {
  const params = useParams<{ boardId: string }>();
  const router = useRouter();
  const boardId = params.boardId;
  const board = getBoardById(boardId);

  // INTEGRATION: seed local state from getTasksForBoard + a server read, then keep
  // optimistic updates here and revalidate after every mutation callback.
  const [tasks, setTasks] = useState<Task[]>(() => getTasksForBoard(boardId));
  const [view, setView] = useState<BoardView | null>(null);
  const [filters, setFilters] = useState<BoardFilters>(EMPTY_BOARD_FILTERS);
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("default");
  const [group, setGroup] = useState<GroupKey>("status");
  const [mobileStatus, setMobileStatus] = useState<TaskStatus>("backlog");
  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [newTaskStatus, setNewTaskStatus] = useState<TaskStatus>("todo");
  const [actionsTaskId, setActionsTaskId] = useState<string | null>(null);
  const isDesktop = useMediaQuery("(min-width: 1024px)");
  // Board view is the default on every breakpoint; on mobile it becomes the
  // single-status scroll-snap column with status pill tabs. List stays one
  // toggle away on both.
  const currentView: BoardView = view ?? "board";

  const visibleTasks = useMemo(
    () => sortTasks(filterTasks(tasks, filters, search), sort),
    [tasks, filters, search, sort],
  );
  const isFiltered = hasActiveFilters(filters, search);
  const showEmptyResults = visibleTasks.length === 0 && isFiltered;
  const actionsTask = actionsTaskId
    ? (tasks.find((task) => task.id === actionsTaskId) ?? null)
    : null;

  function resetFilters() {
    setFilters({ ...EMPTY_BOARD_FILTERS });
    setSearch("");
  }

  function openNewTask(status?: TaskStatus) {
    setNewTaskStatus(status ?? "todo");
    setNewTaskOpen(true);
  }

  function buildTask(values: NewTaskValues): Task {
    return {
      id: newId("task"),
      boardId,
      title: values.title,
      subtitle: values.subtitle,
      description: values.description,
      status: values.status,
      priority: values.priority,
      assignees: allMembers.filter((member) => values.assigneeIds.includes(member.id)),
      labels: allLabels.filter((label) => values.labelIds.includes(label.id)),
      dueDate: values.dueDate,
      checklist: values.checklist.map((item) => ({
        id: newId("check"),
        label: item.label,
        completed: item.completed,
      })),
      commentsCount: 0,
      attachmentsCount: 0,
      createdAt: new Date().toISOString(),
      activity: [],
    };
  }

  async function handleCreateTask(values: NewTaskValues) {
    try {
      const { task: created } = await taskflowApi.createTask({
        boardId,
        title: values.title,
        subtitle: values.subtitle,
        description: values.description,
        status: values.status,
        priority: values.priority,
        dueAt: values.dueDate ? values.dueDate + "T12:00:00.000Z" : null,
      });

      const checklist = [];
      for (const item of values.checklist) {
        const response = await taskflowApi.addChecklistItem(created.id, item.label);
        checklist.push({
          id: response.item.id,
          label: response.item.label,
          completed: response.item.completed,
        });
      }
      if (values.labelIds.length > 0) {
        await taskflowApi.setTaskLabels(created.id, values.labelIds);
      }
      if (values.assigneeIds.length > 0) {
        await taskflowApi.setTaskAssignees(created.id, values.assigneeIds);
      }

      const task: Task = {
        ...buildTask(values),
        id: created.id,
        createdAt: created.createdAt,
        checklist,
      };
      setTasks((previous) => [...previous, task]);
      toast.success("Task created");
      void syncStore();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create the task");
    }
  }

  async function handleQuickAdd(status: TaskStatus, title: string) {
    try {
      const { task: created } = await taskflowApi.createTask({
        boardId,
        title,
        status,
        priority: "medium",
      });
      void syncStore();
      setTasks((previous) => [
        ...previous,
        {
          ...buildTask({
            title,
            status,
            priority: "medium",
            assigneeIds: [],
            labelIds: [],
            checklist: [],
          }),
          id: created.id,
          createdAt: created.createdAt,
        },
      ]);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not add the task");
    }
  }

  function handleMoveTask(taskId: string, status: TaskStatus, index: number) {
    void taskflowApi
      .updateTask(taskId, { status })
      .catch(() => toast.error("Could not move the task"));
    setTasks((previous) => {
      const task = previous.find((item) => item.id === taskId);
      if (!task) return previous;
      const rest = previous.filter((item) => item.id !== taskId);
      const destination = rest.filter((item) => item.status === status);
      const insertAt = Math.max(0, Math.min(index, destination.length));
      const moved: Task = { ...task, status };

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
    });
  }

  function handleUpdateTask(taskId: string, changes: TaskChanges) {
    if (changes.status) {
      void taskflowApi
        .updateTask(taskId, { status: changes.status })
        .catch(() => toast.error("Could not update the task"));
    }
    if (changes.priority) {
      void taskflowApi
        .updateTask(taskId, { priority: changes.priority })
        .catch(() => toast.error("Could not update the task"));
    }
    if (changes.assigneeIds) {
      void taskflowApi
        .setTaskAssignees(taskId, changes.assigneeIds)
        .catch(() => toast.error("Could not update assignees"));
    }
    setTasks((previous) => {
      const task = previous.find((item) => item.id === taskId);
      if (!task) return previous;
      const nextTask: Task = { ...task };
      if (changes.priority) nextTask.priority = changes.priority;
      if (changes.assigneeIds) {
        const ids = changes.assigneeIds;
        nextTask.assignees = allMembers.filter((member) => ids.includes(member.id));
      }
      if (changes.status && changes.status !== task.status) {
        nextTask.status = changes.status;
        return [...previous.filter((item) => item.id !== taskId), nextTask];
      }
      return previous.map((item) => (item.id === taskId ? nextTask : item));
    });
  }

  function handleDeleteTask(taskId: string) {
    setTasks((previous) => previous.filter((task) => task.id !== taskId));
    void taskflowApi
      .deleteTask(taskId)
      .then(() => toast.success("Task deleted"))
      .catch(() => toast.error("Could not delete the task"));
  }

  function handleBoardAction(action: BoardMenuAction) {
    if (action === "archive") {
      void taskflowApi
        .updateBoard(boardId, { archived: true })
        .then(() => {
          toast.success("Board archived");
          router.push("/boards");
        })
        .catch(() => toast.error("Could not archive the board"));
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
        members={board.members}
        labels={allLabels}
      />

      <div className="hidden min-h-0 flex-1 flex-col gap-3 lg:flex">
        <BoardHeader
          board={board}
          view={currentView}
          onViewChange={setView}
          onBoardAction={handleBoardAction}
          onShare={handleShare}
          onViewPreset={handleViewPreset}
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
              members={board.members}
              labels={allLabels}
              onNewTask={() => openNewTask()}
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
                  onQuickAdd={handleQuickAdd}
                  onActions={(task) => setActionsTaskId(task.id)}
                  onSort={handleColumnSort}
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
                onActions={(task) => setActionsTaskId(task.id)}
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
              onActions={(task) => setActionsTaskId(task.id)}
              onNewTask={openNewTask}
            />
          ) : (
            <ListView
              tasks={visibleTasks}
              boardId={boardId}
              group={group}
              onActions={(task) => setActionsTaskId(task.id)}
            />
          )
        ) : null}
      </div>

      <MobileFab onClick={() => openNewTask(mobileStatus)} />

      <NewTaskForm
        open={newTaskOpen}
        onOpenChange={setNewTaskOpen}
        defaultStatus={newTaskStatus}
        members={board.members}
        labels={allLabels}
        onCreateTask={handleCreateTask}
      />

      <TaskActionsDrawer
        task={actionsTask}
        members={board.members}
        open={Boolean(actionsTask)}
        onOpenChange={(open) => {
          if (!open) setActionsTaskId(null);
        }}
        onUpdateTask={handleUpdateTask}
        onDeleteTask={handleDeleteTask}
      />
    </div>
  );
}
