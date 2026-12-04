"use client";

import { arrayMove } from "@dnd-kit/sortable";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  TaskActivity,
  buildInitialComments,
  type TaskComment,
} from "@/components/task/task-activity";
import { TaskChecklist } from "@/components/task/task-checklist";
import { TaskDescription } from "@/components/task/task-description";
import { TaskHero } from "@/components/task/task-hero";
import { TaskMetadata } from "@/components/task/task-metadata";
import { TaskMobileBar } from "@/components/task/task-mobile-bar";
import { TaskPageError, TaskPageSkeleton } from "@/components/task/task-page-states";
import { TaskTopBar } from "@/components/task/task-top-bar";
import { currentUser, getBoardById, getTaskById, getTasksForBoard } from "@/lib/mock-data";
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

  // Mock lookup deliberately hydrates after mount so the route can show its
  // skeleton. Replace this effect with the real task query when integrating.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    const found = getTaskById(taskId);
    const owner = getBoardById(boardId);

    // INTEGRATION: replace this synchronous mock lookup with the task query.
    // The skeleton covers the first paint / navigation boundary and the error
    // state covers not-found without blanking the route.
    if (!found || !owner || found.boardId !== boardId) {
      setTask(null);
      setLoadState("error");
      return;
    }

    // Mock data can seed the same label twice; de-dupe on load so React keys and counts stay stable.
    const labels = found.labels.filter(
      (label, index, all) => all.findIndex((item) => item.id === label.id) === index,
    );
    setTask({ ...found, labels });
    setComments(buildInitialComments(found));
    setLoadState("ready");
  }, [attempt, boardId, taskId]);
  /* eslint-enable react-hooks/set-state-in-effect */

  function patchTask(patch: Partial<Task>) {
    setTask((previous) => (previous ? { ...previous, ...patch } : previous));
  }

  function updateTitle(title: string) {
    patchTask({ title });
  }

  function updateStatus(status: TaskStatus) {
    patchTask({ status });
  }

  function updatePriority(priority: Priority) {
    patchTask({ priority });
  }

  function updateDueDate(dueDate?: string) {
    patchTask({ dueDate });
  }

  function updateDescription(description: string) {
    patchTask({ description });
  }

  function toggleAssignee(member: Member) {
    if (!task) return;
    const assigned = task.assignees.some((assignee) => assignee.id === member.id);
    patchTask({
      assignees: assigned
        ? task.assignees.filter((assignee) => assignee.id !== member.id)
        : [...task.assignees, member],
    });
  }

  function toggleLabel(label: TaskLabel) {
    if (!task) return;
    const active = task.labels.some((item) => item.id === label.id);
    patchTask({
      labels: active ? task.labels.filter((item) => item.id !== label.id) : [...task.labels, label],
    });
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

    // INTEGRATION: persist the toggle (server action / API) keyed by taskId, itemId, completed.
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
    // INTEGRATION: create the checklist items server-side.
  }

  function updateChecklistItem(itemId: string, label: string) {
    if (!task) return;
    patchTask({
      checklist: task.checklist.map((item) => (item.id === itemId ? { ...item, label } : item)),
    });
  }

  function deleteChecklistItem(itemId: string) {
    if (!task) return;
    patchTask({ checklist: task.checklist.filter((item) => item.id !== itemId) });
  }

  function reorderChecklist(activeId: string, overId: string) {
    if (!task) return;
    const from = task.checklist.findIndex((item) => item.id === activeId);
    const to = task.checklist.findIndex((item) => item.id === overId);
    if (from < 0 || to < 0 || from === to) return;
    patchTask({ checklist: arrayMove(task.checklist, from, to) });
  }

  function moveChecklistItem(itemId: string, direction: -1 | 1) {
    if (!task) return;
    const from = task.checklist.findIndex((item) => item.id === itemId);
    const to = from + direction;
    if (from < 0 || to < 0 || to >= task.checklist.length) return;
    patchTask({ checklist: arrayMove(task.checklist, from, to) });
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
    // INTEGRATION: post the comment and replace the optimistic entry with the saved row.
  }

  function handleDuplicate() {
    toast.success("Task duplicated");
    // INTEGRATION: create the copy, then navigate to the new task.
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
    toast.success("Task deleted");
    // INTEGRATION: await the delete mutation before navigating.
    router.push(`/boards/${boardId}`);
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
