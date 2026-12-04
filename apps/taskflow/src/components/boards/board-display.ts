import { formatDistanceToNowStrict } from "date-fns";
import type { Board, BoardKind } from "@/types/board";
import { getBoardTaskTotal } from "@/lib/board-utils";

export type BoardFilter = "all" | "pinned" | "personal" | "team" | "projects" | "archived";
export type BoardSort = "updated" | "name" | "tasks";
export type BoardView = "grid" | "list";

export const BOARD_KIND_LABEL: Record<BoardKind, string> = {
  personal: "Personal",
  team: "Team",
  project: "Project",
};

export const BOARD_KIND_OPTIONS: { value: BoardKind; label: string; hint: string }[] = [
  { value: "personal", label: "Personal", hint: "Just for you" },
  { value: "team", label: "Team", hint: "Shared group" },
  { value: "project", label: "Project", hint: "Time-boxed work" },
];

export const BOARD_FILTER_OPTIONS: { value: BoardFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "pinned", label: "Pinned" },
  { value: "personal", label: "Personal" },
  { value: "team", label: "Team" },
  { value: "projects", label: "Projects" },
  { value: "archived", label: "Archived" },
];

export const BOARD_SORT_OPTIONS: { value: BoardSort; label: string }[] = [
  { value: "updated", label: "Recently updated" },
  { value: "name", label: "Name" },
  { value: "tasks", label: "Most tasks" },
];

export function matchesBoardFilter(board: Board, filter: BoardFilter): boolean {
  switch (filter) {
    case "all":
      return !board.archived;
    case "pinned":
      return !board.archived && board.pinned;
    case "personal":
      return !board.archived && board.kind === "personal";
    case "team":
      return !board.archived && board.kind === "team";
    case "projects":
      return !board.archived && board.kind === "project";
    case "archived":
      return board.archived;
  }
}

export function getFilterCount(boards: Board[], filter: BoardFilter): number {
  return boards.reduce(
    (count, board) => (matchesBoardFilter(board, filter) ? count + 1 : count),
    0,
  );
}

export function filterAndSortBoards(
  boards: Board[],
  filter: BoardFilter,
  search: string,
  sort: BoardSort,
): Board[] {
  const query = search.trim().toLowerCase();
  return boards
    .filter((board) => {
      if (!matchesBoardFilter(board, filter)) return false;
      if (!query) return true;
      return (board.name + " " + (board.description ?? "")).toLowerCase().includes(query);
    })
    .sort((a, b) => {
      switch (sort) {
        case "name":
          return a.name.localeCompare(b.name);
        case "tasks":
          return getBoardTaskTotal(b) - getBoardTaskTotal(a) || a.name.localeCompare(b.name);
        case "updated":
        default:
          return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
      }
    });
}

export function formatUpdatedAgo(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "just now";
  const elapsed = Date.now() - date.getTime();
  if (elapsed < 60_000) return "just now";
  return formatDistanceToNowStrict(date, { addSuffix: true })
    .replace("about ", "")
    .replace(/ hours?/, "h")
    .replace(/ minutes?/, "m")
    .replace(/ days?/, "d")
    .replace(/ months?/, "mo")
    .replace(/ years?/, "y")
    .replace(/ seconds?/, "s");
}

export function createBoardId(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "")
    .slice(0, 36);
  return (slug || "board") + "-" + Date.now().toString(36).slice(-5);
}
