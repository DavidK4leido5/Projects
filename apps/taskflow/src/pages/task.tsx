import { arrayMove } from "@dnd-kit/sortable";
import { Suspense, useMemo } from "react";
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
import { useBoardMembers } from "@/hooks/use-collab";
import { usePermissions } from "@/hooks/use-permissions";
import { ACTIONS } from "@/permissions/policy";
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
  const permissions = usePermissions();
  const boardMemberships = useBoardMembers(board.id);

  const boardMembers = useMemo<Member[]>(() => {
    return boardMemberships
      .filter((member) => member.isActive !== false)
      .map((member) => ({
        id: member.userId,
        name: member.name,
        email: member.email,
        avatarUrl: member.avatarUrl,
      }));
  }, [boardMemberships]);
  const currentUser = workspace.currentUser;
  const canUpdateField = (field: string) =>
    permissions.can(ACTIONS.taskUpdate, { boardId: board.id, changedFields: [field] });
  const canEditTitle = canUpdateField("title");
  const canUpdateStatus = canUpdateField("status");
  const canDeleteTask = permissions.can(ACTIONS.taskDelete, { boardId: board.id });
  const canDuplicateTask = permissions.can(ACTIONS.taskCreate, { boardId: board.id });
  const canAssignOthers = permissions.can(ACTIONS.taskAssignOthers, { boardId: board.id });
  const canAssignSelf = permissions.can(ACTIONS.taskAssignSelf, {
    boardId: board.id,
    targetUserId: currentUser.id,
  });
  const isDeveloperTask = task.taskType === "developer";
  const isAssignee = task.assignees.some((assignee) => assignee.id === currentUser.id);
  const canEditDeveloperFields = !permissions.isUser || isAssignee;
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
    updateTask.mutate(
      { id: task.id, input: { priority } },
      { onError: (error) => toast.error(errorMessage(error, "Could not update priority")) },
    );
  }

  function updateDueDate(dueDate?: string) {
    updateTask.mutate(
      {
        id: task.id,
        input: { dueAt: dueDate ? dueDate + "T12:00:00.000Z" : null },
      },
      { onError: (error) => toast.error(errorMessage(error, "Could not update the due date")) },
    );
  }

  function updateDescription(description: string) {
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

  function toggleAssignee(member: Member) {
    const canChange = canAssignOthers || (canAssignSelf && member.id === currentUser.id);
    if (!canChange) return;
    const assigned = task.assignees.some((assignee) => assignee.id === member.id);
    const userIds = assigned
      ? task.assignees
          .filter((assignee) => assignee.id !== member.id)
          .map((assignee) => assignee.id)
      : [...task.assignees.map((assignee) => assignee.id), member.id];
    setTaskAssignees.mutate(
      { taskId: task.id, userIds },
      { onError: (error) => toast.error(errorMessage(error, "Could not update assignees")) },
    );
  }

  function toggleLabel(label: TaskLabel) {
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
    for (const label of labels) {
      addChecklistItem.mutate(
        { taskId: task.id, label },
        { onError: (error) => toast.error(errorMessage(error, "Could not add checklist items")) },
      );
    }
  }

  function updateChecklistItemLabel(itemId: string, label: string) {
    updateChecklistItem.mutate(
      { id: itemId, input: { label } },
      { onError: (error) => toast.error(errorMessage(error, "Could not update the checklist")) },
    );
  }

  function updateChecklistCommit(itemId: string, commitSha: string) {
    if (!canEditDeveloperFields) return;
    updateChecklistItem.mutate(
      { id: itemId, input: { commitSha } },
      { onError: (error) => toast.error(errorMessage(error, "Could not save the commit")) },
    );
  }

  function deleteChecklistItemById(itemId: string) {
    deleteChecklistItem.mutate(itemId, {
      onError: (error) => toast.error(errorMessage(error, "Could not delete the checklist item")),
    });
  }

  function persistChecklistOrder(items: Task["checklist"]) {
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
        onOpenComments={() => openComments(task.id)}
        commentCount={task.commentsCount}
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
              />
            </div>

            <div className="lg:hidden">
              <TaskMetadata
                variant="accordion"
                task={task}
                board={board}
                labels={workspace.labels}
                members={boardMembers}
                currentUser={currentUser}
                canAssignOthers={canAssignOthers}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onPullRequestUrlChange={updatePullRequestUrl}
                onToggleAssignee={toggleAssignee}
                onPriorityChange={updatePriority}
                onDueDateChange={updateDueDate}
                onToggleLabel={toggleLabel}
              />
            </div>

            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2 lg:space-y-6">
              <TaskDescription description={task.description} onSave={updateDescription} />
              <TaskAttachments task={task} boardId={board.id} />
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
                members={boardMembers}
                currentUser={currentUser}
                canAssignOthers={canAssignOthers}
                canEditDeveloperFields={canEditDeveloperFields}
                developerFieldsDisabledReason={developerFieldsDisabledReason}
                onPullRequestUrlChange={updatePullRequestUrl}
                onToggleAssignee={toggleAssignee}
                onPriorityChange={updatePriority}
                onDueDateChange={updateDueDate}
                onToggleLabel={toggleLabel}
              />
            </aside>
          </div>
        </div>
      </div>

      <TaskMobileBar onAdd={addChecklistItems} />
    </div>
  );
}
