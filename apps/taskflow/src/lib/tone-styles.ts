import type { BoardTint } from "@/types/board";
import type { Priority, TaskStatus } from "@/types/task";

export const tintStyles: Record<
  BoardTint,
  { tile: string; dot: string; soft: string; solid: string; text: string }
> = {
  violet: {
    tile: "bg-violet-100 text-violet-700 dark:bg-violet-400/15 dark:text-violet-300",
    dot: "bg-violet-500",
    soft: "bg-violet-50 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300",
    solid: "bg-violet-500",
    text: "text-violet-700 dark:text-violet-300",
  },
  pink: {
    tile: "bg-pink-100 text-pink-700 dark:bg-pink-400/15 dark:text-pink-300",
    dot: "bg-pink-500",
    soft: "bg-pink-50 text-pink-700 dark:bg-pink-400/10 dark:text-pink-300",
    solid: "bg-pink-500",
    text: "text-pink-700 dark:text-pink-300",
  },
  blue: {
    tile: "bg-sky-100 text-sky-700 dark:bg-sky-400/15 dark:text-sky-300",
    dot: "bg-sky-500",
    soft: "bg-sky-50 text-sky-700 dark:bg-sky-400/10 dark:text-sky-300",
    solid: "bg-sky-500",
    text: "text-sky-700 dark:text-sky-300",
  },
  green: {
    tile: "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300",
    dot: "bg-emerald-500",
    soft: "bg-emerald-50 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    solid: "bg-emerald-500",
    text: "text-emerald-700 dark:text-emerald-300",
  },
  amber: {
    tile: "bg-amber-100 text-amber-700 dark:bg-amber-400/15 dark:text-amber-300",
    dot: "bg-amber-500",
    soft: "bg-amber-50 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    solid: "bg-amber-500",
    text: "text-amber-700 dark:text-amber-300",
  },
  rose: {
    tile: "bg-rose-100 text-rose-700 dark:bg-rose-400/15 dark:text-rose-300",
    dot: "bg-rose-500",
    soft: "bg-rose-50 text-rose-700 dark:bg-rose-400/10 dark:text-rose-300",
    solid: "bg-rose-500",
    text: "text-rose-700 dark:text-rose-300",
  },
  slate: {
    tile: "bg-slate-100 text-slate-700 dark:bg-slate-400/15 dark:text-slate-300",
    dot: "bg-slate-500",
    soft: "bg-slate-50 text-slate-700 dark:bg-slate-400/10 dark:text-slate-300",
    solid: "bg-slate-500",
    text: "text-slate-700 dark:text-slate-300",
  },
};

export const statusStyles: Record<
  TaskStatus,
  { text: string; soft: string; dot: string; bar: string; label: string }
> = {
  backlog: {
    text: "text-slate-500 dark:text-slate-400",
    soft: "bg-slate-100 text-slate-600 dark:bg-slate-400/10 dark:text-slate-300",
    dot: "bg-slate-400",
    bar: "bg-slate-300 dark:bg-slate-500",
    label: "Backlog",
  },
  todo: {
    text: "text-blue-600 dark:text-blue-400",
    soft: "bg-blue-100 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300",
    dot: "bg-blue-500",
    bar: "bg-blue-400 dark:bg-blue-500",
    label: "To Do",
  },
  in_progress: {
    text: "text-amber-600 dark:text-amber-400",
    soft: "bg-amber-100 text-amber-700 dark:bg-amber-400/10 dark:text-amber-300",
    dot: "bg-amber-500",
    bar: "bg-amber-400 dark:bg-amber-500",
    label: "In Progress",
  },
  in_review: {
    text: "text-violet-600 dark:text-violet-400",
    soft: "bg-violet-100 text-violet-700 dark:bg-violet-400/10 dark:text-violet-300",
    dot: "bg-violet-500",
    bar: "bg-violet-400 dark:bg-violet-500",
    label: "In Review",
  },
  done: {
    text: "text-emerald-600 dark:text-emerald-400",
    soft: "bg-emerald-100 text-emerald-700 dark:bg-emerald-400/10 dark:text-emerald-300",
    dot: "bg-emerald-500",
    bar: "bg-emerald-400 dark:bg-emerald-500",
    label: "Done",
  },
};

export const priorityStyles: Record<Priority, { text: string; soft: string; label: string }> = {
  low: {
    text: "text-slate-500 dark:text-slate-400",
    soft: "bg-slate-100 text-slate-600 dark:bg-slate-400/10 dark:text-slate-300",
    label: "Low",
  },
  medium: {
    text: "text-blue-600 dark:text-blue-400",
    soft: "bg-blue-100 text-blue-700 dark:bg-blue-400/10 dark:text-blue-300",
    label: "Medium",
  },
  high: {
    text: "text-orange-600 dark:text-orange-400",
    soft: "bg-orange-100 text-orange-700 dark:bg-orange-400/10 dark:text-orange-300",
    label: "High",
  },
  urgent: {
    text: "text-red-600 dark:text-red-400",
    soft: "bg-red-100 text-red-700 dark:bg-red-400/10 dark:text-red-300",
    label: "Urgent",
  },
};
