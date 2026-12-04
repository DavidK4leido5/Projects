import type { Board } from "@/types/board";
import type { Task, TaskStatus } from "@/types/task";

export const EMPTY_STATUS_COUNTS: Record<TaskStatus, number> = {
  backlog: 0,
  todo: 0,
  in_progress: 0,
  in_review: 0,
  done: 0,
};

export function getStatusDistribution(tasks: Task[]): Record<TaskStatus, number> {
  const counts = { ...EMPTY_STATUS_COUNTS };
  for (const task of tasks) counts[task.status] += 1;
  return counts;
}

export function getBoardProgress(tasks: Task[]): number {
  const items = tasks.flatMap((task) => task.checklist);
  if (items.length === 0) return 0;
  return Math.round((items.filter((item) => item.completed).length / items.length) * 100);
}

export function withBoardStats(
  board: Omit<Board, "taskCounts" | "progress">,
  tasks: Task[],
): Board {
  return {
    ...board,
    taskCounts: getStatusDistribution(tasks),
    progress: getBoardProgress(tasks),
  };
}

export function getBoardTaskTotal(board: Board): number {
  return Object.values(board.taskCounts).reduce((total, count) => total + count, 0);
}

export function getBoardInProgress(board: Board): number {
  return board.taskCounts.in_progress;
}

export function getStatusSegmentPercentages(
  counts: Record<TaskStatus, number>,
): Array<{ status: TaskStatus; percentage: number }> {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return (Object.keys(counts) as TaskStatus[]).map((status) => ({
    status,
    percentage: total === 0 ? 0 : (counts[status] / total) * 100,
  }));
}
