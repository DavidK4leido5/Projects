import { useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type Over,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { getTaskStatusLabel } from "@/lib/task-utils";
import { TASK_STATUSES } from "@/types/task";
import type { Task, TaskStatus } from "@/types/task";
import { KanbanColumn } from "./kanban-column";
import { TaskCard } from "./task-card";

interface KanbanBoardProps {
  boardId: string;
  tasks: Task[];
  /** INTEGRATION: persist the new status + destination index, then revalidate. */
  onMoveTask: (taskId: string, status: TaskStatus, index: number) => void;
  /** Opens the create-task modal with the clicked column preselected. */
  onNewTask: (status: TaskStatus) => void;
  /** Prefetches the create-task modal chunk on hover/focus intent. */
  onNewTaskIntent?: () => void;
  onActions: (task: Task) => void;
  /** Prefetches the task-actions drawer chunk on hover/focus intent. */
  onActionsIntent?: () => void;
  /** Board URL with filters, carried into task links so Back restores them. */
  boardHref?: string;
  onSort: (sort: "priority" | "due") => void;
  /** Quick-add is a task:create action. */
  canQuickAdd?: boolean;
  /** Dragging is a task:move action; non-assignees cannot drag collaborative tasks. */
  canDragTask?: (task: Task) => boolean;
}

function statusFromOver(over: Over | null): TaskStatus | null {
  if (!over) return null;
  const data = over.data.current as { status?: TaskStatus } | undefined;
  return data?.status ?? null;
}

export function KanbanBoard({
  boardId,
  tasks,
  onMoveTask,
  onNewTask,
  onNewTaskIntent,
  onActions,
  onActionsIntent,
  boardHref,
  onSort,
  canQuickAdd = true,
  canDragTask = () => true,
}: KanbanBoardProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [overStatus, setOverStatus] = useState<TaskStatus | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const activeTask = activeId ? tasks.find((task) => task.id === activeId) : undefined;

  function titleOf(id: UniqueIdentifier): string {
    return tasks.find((task) => task.id === String(id))?.title ?? "task";
  }

  const announcements: Announcements = {
    onDragStart({ active }) {
      return `Picked up task ${titleOf(active.id)}. Press space to drop, escape to cancel.`;
    },
    onDragOver({ active, over }) {
      const status = statusFromOver(over);
      return status
        ? `Task ${titleOf(active.id)} is over the ${getTaskStatusLabel(status)} column.`
        : `Task ${titleOf(active.id)} is not over a column.`;
    },
    onDragEnd({ active, over }) {
      const status = statusFromOver(over);
      return status
        ? `Dropped task ${titleOf(active.id)} in ${getTaskStatusLabel(status)}.`
        : `Dropped task ${titleOf(active.id)}.`;
    },
    onDragCancel({ active }) {
      return `Dragging cancelled. Returned ${titleOf(active.id)} to its column.`;
    },
  };

  function handleDragStart(event: DragStartEvent) {
    setActiveId(String(event.active.id));
    setOverStatus(null);
  }

  function handleDragOver(event: DragOverEvent) {
    setOverStatus(statusFromOver(event.over ?? null));
  }

  function handleDragEnd(event: DragEndEvent) {
    setActiveId(null);
    setOverStatus(null);
    const { active, over } = event;
    if (!over) return;
    const task = tasks.find((item) => item.id === String(active.id));
    if (!task || !canDragTask(task)) return;
    const overData = over.data.current as { type?: string; status?: TaskStatus } | undefined;
    const destination = overData?.status;
    if (!destination) return;

    if (overData?.type === "column") {
      onMoveTask(task.id, destination, tasks.filter((item) => item.status === destination).length);
      return;
    }

    const destinationTasks = tasks.filter((item) => item.status === destination);
    const overIndex = destinationTasks.findIndex((item) => item.id === String(over.id));
    onMoveTask(task.id, destination, overIndex === -1 ? destinationTasks.length : overIndex);
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      accessibility={{ announcements }}
      onDragStart={handleDragStart}
      onDragOver={handleDragOver}
      onDragEnd={handleDragEnd}
      onDragCancel={() => {
        setActiveId(null);
        setOverStatus(null);
      }}
    >
      <div className="flex min-h-0 flex-1 gap-3 overflow-x-auto overflow-y-hidden pb-2">
        {TASK_STATUSES.map((status) => (
          <KanbanColumn
            key={status}
            status={status}
            tasks={tasks.filter((task) => task.status === status)}
            boardId={boardId}
            isOver={overStatus === status}
            showGhost={Boolean(activeTask && overStatus === status && activeTask.status !== status)}
            onActions={onActions}
            onActionsIntent={onActionsIntent}
            onNewTask={onNewTask}
            onNewTaskIntent={onNewTaskIntent}
            boardHref={boardHref}
            onSort={onSort}
            canQuickAdd={canQuickAdd}
            canDragTask={canDragTask}
          />
        ))}
      </div>

      <DragOverlay dropAnimation={null} zIndex={60}>
        {activeTask ? (
          <div className="w-[284px] cursor-grabbing">
            <TaskCard
              task={activeTask}
              boardId={boardId}
              onActions={onActions}
              boardHref={boardHref}
              overlay
            />
          </div>
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
