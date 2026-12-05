import { arrayMove } from "@dnd-kit/sortable";
import { Suspense } from "react";
import { useLocation } from "react-router-dom";
import { useParams, useRouter } from "@/lib/navigation";
import { toast } from "sonner";
import {
  useAddChecklistItem,
  useCreateTask,
  useDeleteChecklistItem,
  useDeleteTask,
  useReorderChecklist,
  useSetTaskLabels,
  useUpdateChecklistItem,
  useWorkspace,
} from "@/hooks/use-workspace";
import { useTaskMutations, useTaskOverlay } from "@/hooks/use-task-mutations";
import { ErrorBoundary } from "@/components/error-boundary";
import {
  TaskAttachments,
  TaskAttachmentsBoundaryFallback,
  TaskAttachmentsSkeleton,
} from "@/components/task/task-attachments";
import { TaskChecklist } from "@/components/task/task-checklist";
import { TaskDescription } from "@/components/task/task-description";
import { TaskHero } from "@/components/task/task-hero";
import { TaskMetadata } from "@/components/task/task-metadata";
import { TaskMobileBar } from "@/components/task/task-mobile-bar";
import { TaskPageError } from "@/components/task/task-page-states";
import { TaskTopBar } from "@/components/task/task-top-bar";
import { getChecklistCount, getTaskProgress } from "@/lib/task-utils";
import { useAppStore } from "@/stores/app-store";
import { useTaskPermissions } from "@/hooks/use-task-permissions";
import type { Member, Priority, Task, TaskLabel, TaskStatus } from "@/types/task";
import type { Board } from "@/types/board";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function TaskPage() {
  const params = useParams<{ boardId: string; taskId: string }>();
  const boardId = params.boardId;
  const taskId = params.taskId;
  const location = useLocation();
  const workspace = useWorkspace();
  const board = workspace.boards.find((item) => item.id === boardId);
  const task = workspace.tasks.find((item) => item.id === taskId && item.boardId === boardId);
  const boardHref =
    (location.state as { boardHref?: string } | null)?.boardHref ?? `/boards/${boardId}`;

  if (!board || !task) {
    return (
      <TaskPageError
        boardId={boardId}
        boardName={board?.name}
        boardHref={boardHref}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return <TaskDetail board={board} task={task} workspace={workspace} boardHref={boardHref} />;
}

function TaskDetail({
  board,
  task: serverTask,
  workspace,
  boardHref,
}: {
  board: Board;
  task: Task;
  workspace: ReturnType<typeof useWorkspace>;
  boardHref: string;
}) {
  const router = useRouter();
  const { moveTask, patchTask, setAssignees, toggleChecklistItem } = useTaskMutations();
  const deleteTask = useDeleteTask();
  const createTask = useCreateTask();
  const addChecklistItem = useAddChecklistItem();
  const updateChecklistItem = useUpdateChecklistItem();
  const deleteChecklistItem = useDeleteChecklistItem();
  const reorderChecklist = useReorderChecklist();
  const setTaskLabels = useSetTaskLabels();
  const currentUser = workspace.currentUser;
  const openComments = useAppStore((state) => state.openComments);

  // Server row from the workspace query plus the pending patch/move/toggle /
  // assignee overlays. Everything below renders the optimistic task.
  const task = useTaskOverlay(serverTask, workspace.members) ?? serverTask;
  const perms = useTaskPermissions(serverTask, board.id);
  const canEditTitle = perms.canUpdateField("title");
  const canUpdateStatus = perms.canUpdateStatus;
  const canDeleteTask = perms.canDeleteTask;
  const canDuplicateTask = perms.canCreateTask;
  const canAssignOthers = perms.canAssignOthers;
  const canAssignSelf = perms.canAssignSelf;
  const canEditPriority = perms.canUpdateField("priority");
  const canEditDueDate = perms.canUpdateField("dueAt");
  const canEditDescription = perms.canUpdateField("description");
  const canManageLabels = perms.canManageLabels;
  const canManageChecklist = perms.canManageChecklist;
  const canManageAttachments = perms.canManageAttachments;
  const canSetAssignees = perms.canSetAssignees;
  const canViewComments = perms.canViewComments;
  const canAssign = canAssignOthers || canAssignSelf;
  const isDeveloperTask = task.taskType === "developer";
  const canEditDeveloperFields = perms.canEditDeveloperFields;
  const developerFieldsDisabledReason = canEditDeveloperFields
    ? undefined
    : "Only assignees can edit developer fields.";

  const actionPending = deleteTask.isPending || createTask.isPending;

  function updateTitle(title: string) {
    if (!canEditTitle) return;
    patchTask(task.id, { title }, { title });
  }

  function updateStatus(status: TaskStatus) {
    if (!canUpdateStatus) return;
    // Status changes share the serialized move queue with board drag/drop.
    moveTask(task.id, status);
  }

  function updatePriority(priority: Priority) {
    if (!canEditPriority) return;
    patchTask(task.id, { priority }, { priority });
  }

  function updateDueDate(dueDate?: string) {
    if (!canEditDueDate) return;
    patchTask(
      task.id,
      { dueDate: dueDate ? dueDate.slice(0, 10) : null },
      { dueAt: dueDate ?? null },
    );
  }

  function updateDescription(description: string) {
    if (!canEditDescription) return;
    patchTask(task.id, { description }, { description });
  }

  function updatePullRequestUrl(pullRequestUrl: string) {
    if (!canEditDeveloperFields) return;
    const next = pullRequestUrl.trim() || null;
    patchTask(task.id, { pullRequestUrl: next }, { pullRequestUrl: next });
  }

  function updateAssignees(assignees: Member[]) {
    const nextIds = assignees.map((member) => member.id);
    if (!canSetAssignees(nextIds)) return;
    setAssignees(task.id, nextIds);
  }

  function toggleLabel(label: TaskLabel) {
    if (!canManageLabels) return;
    const active = task.labels.some((item) => item.id === label.id);
    const labelIds = active
      ? task.labels.filter((item) => item.id !== label.id).map((item) => item.id)
      : [...task.labels.map((item) => item.id), label.id];
    setTaskLabels.mutate(
      { taskId: task.id, labelIds },
      { onError: (error) => toast.error(errorMessage(error, "Could not update labels")) },
    );
  }

  async function toggleChecklistItemById(itemId: string, completed: boolean) {
    if (!canManageChecklist) return;
    const completesAll =
      completed &&
      task.checklist.length > 0 &&
      task.checklist.every((item) => item.id === itemId || item.completed);
    const confirmed = await toggleChecklistItem(task.id, itemId, completed);
    if (confirmed && completesAll) toast.success("Task complete 🎉", { position: "top-center" });
  }

  function addChecklistItems(labels: string[]) {
    if (!canManageChecklist) return;
    for (const label of labels) {
      addChecklistItem.mutate(
        { taskId: task.id, label },
        { onError: (error) => toast.error(errorMessage(error, "Could not add checklist items")) },
      );
    }
  }

  function updateChecklistItemLabel(itemId: string, label: string) {
    if (!canManageChecklist) return;
    updateChecklistItem.mutate(
      { id: itemId, input: { label } },
      { onError: (error) => toast.error(errorMessage(error, "Could not update the checklist")) },
    );
  }

  function updateChecklistCommit(itemId: string, commitSha: string) {
    if (!canManageChecklist || !canEditDeveloperFields) return;
    updateChecklistItem.mutate(
      { id: itemId, input: { commitSha } },
      { onError: (error) => toast.error(errorMessage(error, "Could not save the commit")) },
    );
  }

  function deleteChecklistItemById(itemId: string) {
    if (!canManageChecklist) return;
    deleteChecklistItem.mutate(itemId, {
      onError: (error) => toast.error(errorMessage(error, "Could not delete the checklist item")),
    });
  }

  function persistChecklistOrder(items: Task["checklist"]) {
    if (!canManageChecklist) return;
    reorderChecklist.mutate(
      { taskId: task.id, ids: items.map((item) => item.id) },
      { onError: (error) => toast.error(errorMessage(error, "Could not reorder the checklist")) },
    );
  }

  function reorderChecklistItems(activeId: string, overId: string) {
    const from = task.checklist.findIndex((item) => item.id === activeId);
    const to = task.checklist.findIndex((item) => item.id === overId);
    if (from < 0 || to < 0 || from === to) return;
    persistChecklistOrder(arrayMove(task.checklist, from, to));
  }

  function moveChecklistItem(itemId: string, direction: -1 | 1) {
    const from = task.checklist.findIndex((item) => item.id === itemId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= task.checklist.length) return;
    persistChecklistOrder(arrayMove(task.checklist, from, to));
  }

  function handleDuplicate() {
    if (!canDuplicateTask) return;
    createTask.mutate(
      {
        boardId: board.id,
        title: task.title + " (copy)",
        subtitle: task.subtitle,
        description: task.description,
        status: task.status,
        priority: task.priority,
        taskType: task.taskType,
        dueAt: task.dueDate ? task.dueDate + "T12:00:00.000Z" : null,
      },
      {
        onSuccess: ({ task: created }) => {
          toast.success("Task duplicated");
          router.push(`/boards/${board.id}/tasks/${created.id}`);
        },
        onError: (error) => toast.error(errorMessage(error, "Could not duplicate the task")),
      },
    );
  }

  function openTaskComments() {
    if (!canViewComments) return;
    openComments(task.id);
  }

  async function handleCopyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  }

  function handleDelete() {
    if (!canDeleteTask) return;
    deleteTask.mutate(task.id, {
      onSuccess: () => {
        toast.success("Task deleted");
        router.push(boardHref);
      },
      onError: (error) => toast.error(errorMessage(error, "Could not delete the task")),
    });
  }

  const boardTasks = workspace.tasks.filter((item) => item.boardId === board.id);
  const taskIndex = boardTasks.findIndex((item) => item.id === task.id);
  const previousTask = taskIndex > 0 ? (boardTasks[taskIndex - 1] ?? null) : null;
  const nextTask =
    taskIndex >= 0 && taskIndex < boardTasks.length - 1
      ? (boardTasks[taskIndex + 1] ?? null)
      : null;
  const progress = getTaskProgress(task.checklist);
  const { completed, total } = getChecklistCount(task);

  const metadataProps = {
    task,
    board,
    labels: workspace.labels,
    currentUser,
    boardHref,
    canAssign,
    canAssignOthers,
    canEditPriority,
    canEditDueDate,
    canEditLabels: canManageLabels,
    canEditDeveloperFields,
    developerFieldsDisabledReason,
    onPullRequestUrlChange: updatePullRequestUrl,
    onAssigneesChange: updateAssignees,
    onPriorityChange: updatePriority,
    onDueDateChange: updateDueDate,
    onToggleLabel: toggleLabel,
  };

  return (
    <div className="flex min-h-full flex-col pt-[calc(3rem+env(safe-area-inset-top))] lg:pt-0">
      <TaskTopBar
        board={board}
        task={task}
        boardHref={boardHref}
        previousTask={previousTask}
        nextTask={nextTask}
        onStatusChange={updateStatus}
        onDuplicate={handleDuplicate}
        onCopyLink={handleCopyLink}
        onDelete={handleDelete}
        onOpenComments={canViewComments ? openTaskComments : undefined}
        commentCount={canViewComments ? task.commentsCount : 0}
        pending={actionPending}
        canDuplicate={canDuplicateTask}
        canDelete={canDeleteTask}
        canUpdateStatus={canUpdateStatus}
      />

      <div className="flex-1 pt-4 pb-8 lg:pb-1">
        <div className="mx-auto w-full max-w-[1120px]">
          <TaskHero
            task={task}
            progress={progress}
            completed={completed}
            total={total}
            onTitleChange={updateTitle}
            onStatusChange={updateStatus}
            canEditTitle={canEditTitle}
            canChangeStatus={canUpdateStatus}
          />

          <div className="mt-5 grid grid-cols-1 gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
            <div className="min-w-0">
              <TaskChecklist
                items={task.checklist}
                isDeveloper={isDeveloperTask}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onToggle={toggleChecklistItemById}
                onAdd={addChecklistItems}
                onEdit={updateChecklistItemLabel}
                onDelete={deleteChecklistItemById}
                onReorder={reorderChecklistItems}
                onMove={moveChecklistItem}
                onCommitChange={updateChecklistCommit}
                canEdit={canManageChecklist}
              />
            </div>

            <div className="lg:hidden">
              <TaskMetadata {...metadataProps} variant="accordion" />
            </div>

            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2 lg:space-y-6">
              <TaskDescription
                description={task.description}
                onSave={updateDescription}
                canEdit={canEditDescription}
              />
              <ErrorBoundary fallback={<TaskAttachmentsBoundaryFallback />}>
                <Suspense fallback={<TaskAttachmentsSkeleton />}>
                  <TaskAttachments task={task} boardId={board.id} canEdit={canManageAttachments} />
                </Suspense>
              </ErrorBoundary>
            </div>

            <aside
              className="hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block"
              aria-label="Task details sidebar"
            >
              <TaskMetadata {...metadataProps} variant="sidebar" />
            </aside>
          </div>
        </div>
      </div>

      {canManageChecklist ? <TaskMobileBar onAdd={addChecklistItems} /> : null}
    </div>
  );
}
