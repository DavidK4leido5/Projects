import { arrayMove } from "@dnd-kit/sortable";
import { Suspense } from "react";
import { useParams, useRouter } from "@/lib/navigation";
import { toast } from "sonner";
import {
  useAddChecklistItem,
  useCreateTask,
  useDeleteChecklistItem,
  useDeleteTask,
  useReorderChecklist,
  useSetTaskAssignees,
  useSetTaskLabels,
  useUpdateChecklistItem,
  useUpdateTask,
  useWorkspace,
} from "@/hooks/use-workspace";
import { TaskAttachments } from "@/components/task/task-attachments";
import { TaskChecklist } from "@/components/task/task-checklist";
import { TaskDescription } from "@/components/task/task-description";
import { TaskHero } from "@/components/task/task-hero";
import { TaskMetadata } from "@/components/task/task-metadata";
import { TaskMobileBar } from "@/components/task/task-mobile-bar";
import { TaskPageError, TaskPageSkeleton } from "@/components/task/task-page-states";
import { TaskTopBar } from "@/components/task/task-top-bar";
import { getChecklistCount, getTaskProgress } from "@/lib/task-utils";
import { useCommentsUiStore } from "@/stores/comments-ui-store";
import { useTaskPermissions } from "@/hooks/use-task-permissions";
import type { Member, Priority, Task, TaskLabel, TaskStatus } from "@/types/task";
import type { Board } from "@/types/board";

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function TaskPage() {
  return (
    <Suspense fallback={<TaskPageSkeleton />}>
      <TaskPageContent />
    </Suspense>
  );
}

function TaskPageContent() {
  const params = useParams<{ boardId: string; taskId: string }>();
  const boardId = params.boardId;
  const taskId = params.taskId;
  const workspace = useWorkspace();
  const board = workspace.boards.find((item) => item.id === boardId);
  const task = workspace.tasks.find((item) => item.id === taskId && item.boardId === boardId);

  if (!board || !task) {
    return (
      <TaskPageError
        boardId={boardId}
        boardName={board?.name}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return <TaskDetail board={board} task={task} workspace={workspace} />;
}

function TaskDetail({
  board,
  task,
  workspace,
}: {
  board: Board;
  task: Task;
  workspace: ReturnType<typeof useWorkspace>;
}) {
  const router = useRouter();
  const updateTask = useUpdateTask();
  const deleteTask = useDeleteTask();
  const createTask = useCreateTask();
  const addChecklistItem = useAddChecklistItem();
  const updateChecklistItem = useUpdateChecklistItem();
  const deleteChecklistItem = useDeleteChecklistItem();
  const reorderChecklist = useReorderChecklist();
  const setTaskLabels = useSetTaskLabels();
  const setTaskAssignees = useSetTaskAssignees();
  const currentUser = workspace.currentUser;
  const perms = useTaskPermissions(task, board.id);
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

  const taskPending = updateTask.isPending || deleteTask.isPending;
  const actionPending = taskPending || createTask.isPending;
  const openComments = useCommentsUiStore((state) => state.open);

  function updateTitle(title: string) {
    if (!canEditTitle) return;
    updateTask.mutate(
      { id: task.id, input: { title } },
      { onError: (error) => toast.error(errorMessage(error, "Could not save the title")) },
    );
  }

  function updateStatus(status: TaskStatus) {
    if (!canUpdateStatus) return;
    updateTask.mutate(
      { id: task.id, input: { status } },
      { onError: (error) => toast.error(errorMessage(error, "Could not update status")) },
    );
  }

  function updatePriority(priority: Priority) {
    if (!canEditPriority) return;
    updateTask.mutate(
      { id: task.id, input: { priority } },
      { onError: (error) => toast.error(errorMessage(error, "Could not update priority")) },
    );
  }

  function updateDueDate(dueDate?: string) {
    if (!canEditDueDate) return;
    updateTask.mutate(
      {
        id: task.id,
        input: { dueAt: dueDate ? dueDate + "T12:00:00.000Z" : null },
      },
      { onError: (error) => toast.error(errorMessage(error, "Could not update the due date")) },
    );
  }

  function updateDescription(description: string) {
    if (!canEditDescription) return;
    updateTask.mutate(
      { id: task.id, input: { description } },
      { onError: (error) => toast.error(errorMessage(error, "Could not save the description")) },
    );
  }

  function updatePullRequestUrl(pullRequestUrl: string) {
    if (!canEditDeveloperFields) return;
    updateTask.mutate(
      { id: task.id, input: { pullRequestUrl: pullRequestUrl.trim() || null } },
      {
        onError: (error) => toast.error(errorMessage(error, "Could not save the pull request URL")),
      },
    );
  }

  function updateAssignees(assignees: Member[]) {
    const nextIds = assignees.map((member) => member.id);
    if (!canSetAssignees(nextIds)) return;
    setTaskAssignees.mutate(
      { taskId: task.id, userIds: assignees.map((member) => member.id) },
      { onError: (error) => toast.error(errorMessage(error, "Could not update assignees")) },
    );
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

  function toggleChecklistItem(itemId: string, completed: boolean) {
    if (!canManageChecklist) return;
    const completesAll =
      completed &&
      task.checklist.length > 0 &&
      task.checklist.every((item) => item.id === itemId || item.completed);

    updateChecklistItem.mutate(
      { id: itemId, input: { completed } },
      {
        onSuccess: () => {
          if (completesAll) toast.success("Task complete 🎉", { position: "top-center" });
        },
        onError: (error) => toast.error(errorMessage(error, "Could not update the checklist")),
      },
    );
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
        router.push(`/boards/${board.id}`);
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

  return (
    <div className="flex min-h-full flex-col pt-[calc(3rem+env(safe-area-inset-top))] lg:pt-0">
      <TaskTopBar
        board={board}
        task={task}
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
            pending={updateTask.isPending}
          />

          <div className="mt-5 grid grid-cols-1 gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
            <div className="min-w-0">
              <TaskChecklist
                items={task.checklist}
                isDeveloper={isDeveloperTask}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onToggle={toggleChecklistItem}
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
              <TaskMetadata
                variant="accordion"
                task={task}
                board={board}
                labels={workspace.labels}
                currentUser={currentUser}
                canAssign={canAssign}
                canAssignOthers={canAssignOthers}
                canEditPriority={canEditPriority}
                canEditDueDate={canEditDueDate}
                canEditLabels={canManageLabels}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onPullRequestUrlChange={updatePullRequestUrl}
                onAssigneesChange={updateAssignees}
                onPriorityChange={updatePriority}
                onDueDateChange={updateDueDate}
                onToggleLabel={toggleLabel}
              />
            </div>

            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2 lg:space-y-6">
              <TaskDescription
                description={task.description}
                onSave={updateDescription}
                canEdit={canEditDescription}
              />
              <TaskAttachments task={task} boardId={board.id} canEdit={canManageAttachments} />
            </div>

            <aside
              className="hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block"
              aria-label="Task details sidebar"
            >
              <TaskMetadata
                variant="sidebar"
                task={task}
                board={board}
                labels={workspace.labels}
                currentUser={currentUser}
                canAssign={canAssign}
                canAssignOthers={canAssignOthers}
                canEditPriority={canEditPriority}
                canEditDueDate={canEditDueDate}
                canEditLabels={canManageLabels}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onPullRequestUrlChange={updatePullRequestUrl}
                onAssigneesChange={updateAssignees}
                onPriorityChange={updatePriority}
                onDueDateChange={updateDueDate}
                onToggleLabel={toggleLabel}
              />
            </aside>
          </div>
        </div>
      </div>

      {canManageChecklist ? <TaskMobileBar onAdd={addChecklistItems} /> : null}
    </div>
  );
}
