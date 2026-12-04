import { arrayMove } from "@dnd-kit/sortable";
import { useParams, useRouter } from "@/lib/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { taskflowApi } from "@/lib/api";
import { TaskActivity, type TaskComment } from "@/components/task/task-activity";
import { TaskChecklist } from "@/components/task/task-checklist";
import { TaskDescription } from "@/components/task/task-description";
import { TaskHero } from "@/components/task/task-hero";
import { TaskMetadata } from "@/components/task/task-metadata";
import { TaskMobileBar } from "@/components/task/task-mobile-bar";
import { TaskPageError, TaskPageSkeleton } from "@/components/task/task-page-states";
import { TaskTopBar } from "@/components/task/task-top-bar";
import { currentUser, getBoardById, getTaskById, getTasksForBoard } from "@/lib/data-store";
import { getChecklistCount, getTaskProgress } from "@/lib/task-utils";
import type { ChecklistItem, Member, Priority, Task, TaskLabel, TaskStatus } from "@/types/task";

type LoadState = "loading" | "ready" | "error";

/**
 * Individual task page: full page, not a modal.
 *
 * INTEGRATION contract with the (app) shell:
 * - Desktop top bar + breadcrumbs belong to the shell; this page only draws a
 *   compact back link, status select, prev/next and the task actions menu.
 * - The shell hides its mobile top bar on task routes, so TaskTopBar renders the
 *   sticky mobile app bar (back, truncated title, status chip, ... menu).
 * - The shell hides its fixed mobile bottom nav on task routes so the
 *   contextual TaskMobileBar can own the bottom edge; the page reserves pb-28.
 * - The shell already wraps the page in the white inset panel, so this page has
 *   no background/card wrapper of its own.
 *
 * All mutations are optimistic against local task state seeded from mock data.
 * Replace the marked handlers with server actions/API calls when wiring the
 * backend; each handler keeps the same shape the UI expects.
 */
export default function TaskPage() {
  const params = useParams<{ boardId: string; taskId: string }>();
  const boardId = params.boardId;
  const taskId = params.taskId;
  const router = useRouter();

  const [attempt, setAttempt] = useState(0);
  const [loadState, setLoadState] = useState<LoadState>("loading");
  const [task, setTask] = useState<Task | null>(null);
  const [comments, setComments] = useState<TaskComment[]>([]);

  const board = useMemo(() => getBoardById(boardId), [boardId]);
  const boardTasks = useMemo(() => getTasksForBoard(boardId), [boardId]);

  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const found = getTaskById(taskId);
    const owner = getBoardById(boardId);

    if (!found || !owner || found.boardId !== boardId) {
      setTask(null);
      setLoadState("error");
      return;
    }

    const labels = found.labels.filter(
      (label, index, all) => all.findIndex((item) => item.id === label.id) === index,
    );
    setTask({ ...found, labels });
    setLoadState("ready");

    let active = true;
    taskflowApi
      .listComments(taskId)
      .then(({ comments: rows }) => {
        if (!active) return;
        setComments(
          rows.map((comment) => ({
            id: comment.id,
            author:
              comment.authorId === currentUser.id
                ? currentUser
                : { id: comment.authorId, name: comment.authorEmail.split("@")[0] ?? "Member" },
            body: comment.body,
            createdAt: comment.createdAt,
          })),
        );
      })
      .catch(() => {
        if (active) setComments([]);
      });

    return () => {
      active = false;
    };
  }, [attempt, boardId, taskId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function patchTask(patch: Partial<Task>) {
    setTask((previous) => (previous ? { ...previous, ...patch } : previous));
  }

  function updateTitle(title: string) {
    patchTask({ title });
    void taskflowApi
      .updateTask(taskId, { title })
      .catch(() => toast.error("Could not save the title"));
  }

  function updateStatus(status: TaskStatus) {
    patchTask({ status });
    void taskflowApi
      .updateTask(taskId, { status })
      .catch(() => toast.error("Could not update status"));
  }

  function updatePriority(priority: Priority) {
    patchTask({ priority });
    void taskflowApi
      .updateTask(taskId, { priority })
      .catch(() => toast.error("Could not update priority"));
  }

  function updateDueDate(dueDate?: string) {
    patchTask({ dueDate });
    void taskflowApi
      .updateTask(taskId, { dueAt: dueDate ? dueDate + "T12:00:00.000Z" : null })
      .catch(() => toast.error("Could not update the due date"));
  }

  function updateDescription(description: string) {
    patchTask({ description });
    void taskflowApi
      .updateTask(taskId, { description })
      .catch(() => toast.error("Could not save the description"));
  }

  function toggleAssignee(member: Member) {
    if (!task) return;
    const assigned = task.assignees.some((assignee) => assignee.id === member.id);
    const assignees = assigned
      ? task.assignees.filter((assignee) => assignee.id !== member.id)
      : [...task.assignees, member];
    patchTask({ assignees });
    void taskflowApi
      .setTaskAssignees(
        taskId,
        assignees.map((assignee) => assignee.id),
      )
      .catch(() => toast.error("Could not update assignees"));
  }

  function toggleLabel(label: TaskLabel) {
    if (!task) return;
    const active = task.labels.some((item) => item.id === label.id);
    const labels = active
      ? task.labels.filter((item) => item.id !== label.id)
      : [...task.labels, label];
    patchTask({ labels });
    void taskflowApi
      .setTaskLabels(
        taskId,
        labels.map((item) => item.id),
      )
      .catch(() => toast.error("Could not update labels"));
  }

  /**
   * Checklist toggle callback. Local state updates first, so the ring, thin
   * progress bar, counts and stepper all move in the same frame. Hitting 100%
   * fires the completion toast.
   */
  function onToggleChecklistItem(itemId: string, completed: boolean) {
    if (!task) return;
    const checklist = task.checklist.map((item) =>
      item.id === itemId ? { ...item, completed } : item,
    );
    setTask({ ...task, checklist });

    if (completed && checklist.length > 0 && checklist.every((item) => item.completed)) {
      toast.success("Task complete 🎉", { position: "top-center" });
    }

    void taskflowApi
      .updateChecklistItem(itemId, { completed })
      .catch(() => toast.error("Could not update the checklist"));
  }

  function addChecklistItems(labels: string[]) {
    if (!task || labels.length === 0) return;
    const stamp = Date.now();
    const items: ChecklistItem[] = labels.map((label, index) => ({
      id: `${task.id}-c${stamp}-${index}`,
      label,
      completed: false,
    }));
    patchTask({ checklist: [...task.checklist, ...items] });
    void Promise.all(labels.map((label) => taskflowApi.addChecklistItem(taskId, label)))
      .then((responses) => {
        setTask((previous) => {
          if (!previous) return previous;
          const created = responses.map((response) => ({
            id: response.item.id,
            label: response.item.label,
            completed: response.item.completed,
          }));
          return {
            ...previous,
            checklist: [
              ...previous.checklist.filter((item) => !item.id.startsWith(taskId + "-c")),
              ...created,
            ],
          };
        });
      })
      .catch(() => toast.error("Could not add checklist items"));
  }

  function updateChecklistItem(itemId: string, label: string) {
    if (!task) return;
    patchTask({
      checklist: task.checklist.map((item) => (item.id === itemId ? { ...item, label } : item)),
    });
    void taskflowApi
      .updateChecklistItem(itemId, { label })
      .catch(() => toast.error("Could not update the checklist"));
  }

  function deleteChecklistItem(itemId: string) {
    if (!task) return;
    patchTask({ checklist: task.checklist.filter((item) => item.id !== itemId) });
    void taskflowApi
      .deleteChecklistItem(itemId)
      .catch(() => toast.error("Could not delete the checklist item"));
  }

  function reorderChecklist(activeId: string, overId: string) {
    if (!task) return;
    const from = task.checklist.findIndex((item) => item.id === activeId);
    const to = task.checklist.findIndex((item) => item.id === overId);
    if (from < 0 || to < 0 || from === to) return;
    const next = arrayMove(task.checklist, from, to);
    patchTask({ checklist: next });
    void taskflowApi
      .reorderChecklist(
        taskId,
        next.map((item) => item.id),
      )
      .catch(() => toast.error("Could not reorder the checklist"));
  }

  function moveChecklistItem(itemId: string, direction: -1 | 1) {
    if (!task) return;
    const from = task.checklist.findIndex((item) => item.id === itemId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= task.checklist.length) return;
    const next = arrayMove(task.checklist, from, to);
    patchTask({ checklist: next });
    void taskflowApi
      .reorderChecklist(
        taskId,
        next.map((item) => item.id),
      )
      .catch(() => toast.error("Could not reorder the checklist"));
  }

  function addComment(body: string) {
    const trimmed = body.trim();
    if (!trimmed) return;
    const comment: TaskComment = {
      id: `comment-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      author: currentUser,
      body: trimmed,
      createdAt: new Date().toISOString(),
    };
    setComments((previous) => [...previous, comment]);
    void taskflowApi
      .createComment(taskId, trimmed)
      .then(({ comment: created }) => {
        setComments((previous) =>
          previous.map((item) =>
            item.id === comment.id
              ? {
                  id: created.id,
                  author: currentUser,
                  body: created.body,
                  createdAt: created.createdAt,
                }
              : item,
          ),
        );
      })
      .catch(() => toast.error("Could not post the comment"));
  }

  function handleDuplicate() {
    if (!task) return;
    void taskflowApi
      .createTask({
        boardId,
        title: task.title + " (copy)",
        subtitle: task.subtitle,
        description: task.description,
        status: task.status,
        priority: task.priority,
        dueAt: task.dueDate ? task.dueDate + "T12:00:00.000Z" : null,
      })
      .then(({ task: created }) => {
        toast.success("Task duplicated");
        router.push(`/boards/${boardId}/tasks/${created.id}`);
      })
      .catch(() => toast.error("Could not duplicate the task"));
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
    void taskflowApi
      .deleteTask(taskId)
      .then(() => {
        toast.success("Task deleted");
        router.push(`/boards/${boardId}`);
      })
      .catch(() => toast.error("Could not delete the task"));
  }

  function retry() {
    setLoadState("loading");
    setAttempt((value) => value + 1);
  }

  if (loadState === "loading") {
    return <TaskPageSkeleton />;
  }

  if (loadState === "error" || !task || !board) {
    return <TaskPageError boardId={boardId} boardName={board?.name} onRetry={retry} />;
  }

  const progress = getTaskProgress(task.checklist);
  const { completed, total } = getChecklistCount(task);
  const taskIndex = boardTasks.findIndex((item) => item.id === task.id);
  const previousTask = taskIndex > 0 ? (boardTasks[taskIndex - 1] ?? null) : null;
  const nextTask =
    taskIndex >= 0 && taskIndex < boardTasks.length - 1
      ? (boardTasks[taskIndex + 1] ?? null)
      : null;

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
          />

          <div className="mt-5 grid grid-cols-1 gap-6 lg:mt-6 lg:grid-cols-[minmax(0,1fr)_280px] lg:items-start">
            <div className="min-w-0">
              <TaskChecklist
                items={task.checklist}
                onToggle={onToggleChecklistItem}
                onAdd={addChecklistItems}
                onEdit={updateChecklistItem}
                onDelete={deleteChecklistItem}
                onReorder={reorderChecklist}
                onMove={moveChecklistItem}
              />
            </div>

            {/* Metadata accordion sits directly below the checklist on mobile. */}
            <div className="lg:hidden">
              <TaskMetadata
                variant="accordion"
                task={task}
                board={board}
                onToggleAssignee={toggleAssignee}
                onPriorityChange={updatePriority}
                onDueDateChange={updateDueDate}
                onToggleLabel={toggleLabel}
              />
            </div>

            <div className="min-w-0 space-y-5 lg:col-start-1 lg:row-start-2 lg:space-y-6">
              <TaskDescription description={task.description} onSave={updateDescription} />
              <TaskActivity task={task} comments={comments} onAddComment={addComment} />
            </div>

            <aside
              className="hidden lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:block"
              aria-label="Task details sidebar"
            >
              <TaskMetadata
                variant="sidebar"
                task={task}
                board={board}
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
