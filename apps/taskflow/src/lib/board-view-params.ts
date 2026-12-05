import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type {
  BoardFilter,
  BoardSort,
  BoardView as BoardsLayout,
} from "@/components/boards/board-display";
import {
  EMPTY_BOARD_FILTERS,
  type BoardFilters,
  type BoardView,
  type DueFilter,
  type GroupKey,
  type SortKey,
} from "@/components/kanban/types";
import { ROLES, type Role } from "@/permissions/policy";
import { PRIORITIES, type Priority } from "@/types/task";
import type { NotificationFilter } from "@/types/notification";

/**
 * URL is the source of truth for list/board filters, search, sort, grouping and
 * view mode. This module is the only place that knows the query-string schema;
 * pages and the router call the parsers/serializers and hooks below.
 *
 * Pure parsers and serializers are exported for tests and for loaders.
 */

function readEnum<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : fallback;
}

function readPositiveInt(
  value: string | null,
  fallback: number,
  max = Number.MAX_SAFE_INTEGER,
): number {
  if (value === null) return fallback;
  const parsed = Number.parseInt(value, 10);
  if (!Number.isFinite(parsed) || parsed < 1 || parsed > max) return fallback;
  return parsed;
}

/* ------------------------------------------------------------------ */
/* /boards                                                             */
/* ------------------------------------------------------------------ */

export const BOARD_FILTERS: readonly BoardFilter[] = [
  "all",
  "pinned",
  "personal",
  "team",
  "projects",
  "archived",
];
export const BOARD_SORTS: readonly BoardSort[] = ["updated", "name", "tasks"];
export const BOARD_LAYOUTS: readonly BoardsLayout[] = ["grid", "list"];

export interface BoardListParams {
  search: string;
  filter: BoardFilter;
  sort: BoardSort;
  layout: BoardsLayout;
  newBoard: boolean;
}

export const DEFAULT_BOARD_LIST_PARAMS: BoardListParams = {
  search: "",
  filter: "all",
  sort: "updated",
  layout: "grid",
  newBoard: false,
};

export function createDefaultBoardListParams(): BoardListParams {
  return { ...DEFAULT_BOARD_LIST_PARAMS };
}

export function parseBoardListParams(input: string | URLSearchParams): BoardListParams {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return {
    search: params.get("q") ?? "",
    filter: readEnum(params.get("filter"), BOARD_FILTERS, "all"),
    sort: readEnum(params.get("sort"), BOARD_SORTS, "updated"),
    layout: readEnum(params.get("view"), BOARD_LAYOUTS, "grid"),
    newBoard: params.get("new") === "1",
  };
}

export function serializeBoardListParams(value: Partial<BoardListParams>): URLSearchParams {
  const merged = { ...DEFAULT_BOARD_LIST_PARAMS, ...value };
  const params = new URLSearchParams();
  const search = merged.search.trim();
  if (search) params.set("q", search);
  if (merged.filter !== "all") params.set("filter", merged.filter);
  if (merged.sort !== "updated") params.set("sort", merged.sort);
  if (merged.layout !== "grid") params.set("view", merged.layout);
  if (merged.newBoard) params.set("new", "1");
  return params;
}

/* ------------------------------------------------------------------ */
/* /boards/:boardId                                                    */
/* ------------------------------------------------------------------ */

export const BOARD_VIEW_MODES: readonly BoardView[] = ["board", "list"];
export const BOARD_SORT_KEYS: readonly SortKey[] = [
  "default",
  "priority",
  "due",
  "title",
  "created",
];
export const BOARD_GROUP_KEYS: readonly GroupKey[] = ["status", "priority"];
export const BOARD_DUE_FILTERS: readonly DueFilter[] = ["any", "overdue", "today", "week", "none"];
const BOARD_PRIORITIES: readonly Priority[] = [...PRIORITIES];

export interface BoardViewParams {
  view: BoardView;
  search: string;
  sort: SortKey;
  group: GroupKey;
  filters: BoardFilters;
}

export function createDefaultBoardViewParams(): BoardViewParams {
  return {
    view: "board",
    search: "",
    sort: "default",
    group: "status",
    filters: { ...EMPTY_BOARD_FILTERS },
  };
}

export const DEFAULT_BOARD_VIEW_PARAMS: BoardViewParams = createDefaultBoardViewParams();

function readEnumList<T extends string>(
  params: URLSearchParams,
  name: string,
  allowed: readonly T[],
): T[] {
  const seen = new Set<T>();
  for (const value of params.getAll(name)) {
    if ((allowed as readonly string[]).includes(value)) seen.add(value as T);
  }
  return Array.from(seen);
}

/** Repeated id params, trimmed and deduped. */
function readIdList(params: URLSearchParams, name: string): string[] {
  const seen = new Set<string>();
  for (const value of params.getAll(name)) {
    const trimmed = value.trim();
    if (trimmed) seen.add(trimmed);
  }
  return Array.from(seen);
}

export function parseBoardViewParams(input: string | URLSearchParams): BoardViewParams {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return {
    view: readEnum(params.get("view"), BOARD_VIEW_MODES, "board"),
    search: params.get("q") ?? "",
    sort: readEnum(params.get("sort"), BOARD_SORT_KEYS, "default"),
    group: readEnum(params.get("group"), BOARD_GROUP_KEYS, "status"),
    filters: {
      assignees: readIdList(params, "assignee"),
      priorities: readEnumList(params, "priority", BOARD_PRIORITIES),
      labels: readIdList(params, "label"),
      due: readEnum(params.get("due"), BOARD_DUE_FILTERS, "any"),
    },
  };
}

export function serializeBoardViewParams(value: Partial<BoardViewParams>): URLSearchParams {
  const merged: BoardViewParams = {
    ...createDefaultBoardViewParams(),
    ...value,
    filters: { ...EMPTY_BOARD_FILTERS, ...(value.filters ?? {}) },
  };
  const params = new URLSearchParams();
  if (merged.view !== "board") params.set("view", merged.view);
  const search = merged.search.trim();
  if (search) params.set("q", search);
  if (merged.sort !== "default") params.set("sort", merged.sort);
  if (merged.group !== "status") params.set("group", merged.group);
  for (const assignee of merged.filters.assignees) params.append("assignee", assignee);
  for (const priority of merged.filters.priorities) params.append("priority", priority);
  for (const label of merged.filters.labels) params.append("label", label);
  if (merged.filters.due !== "any") params.set("due", merged.filters.due);
  return params;
}

export interface BoardViewPruneContext {
  memberIds: Iterable<string>;
  labelIds: Iterable<string>;
}

/** Drop filter ids that no longer exist on the board (deleted members/labels). */
export function pruneBoardViewParams(
  value: BoardViewParams,
  context: BoardViewPruneContext,
): BoardViewParams {
  const memberIds = new Set(context.memberIds);
  const labelIds = new Set(context.labelIds);
  const assignees = value.filters.assignees.filter((id) => memberIds.has(id));
  const labels = value.filters.labels.filter((id) => labelIds.has(id));
  if (
    assignees.length === value.filters.assignees.length &&
    labels.length === value.filters.labels.length
  ) {
    return value;
  }
  return {
    ...value,
    filters: { ...value.filters, assignees, labels },
  };
}

/** Durable per-board view fallback: keep only boards that still exist. */
export function pruneBoardViews(
  viewByBoard: Record<string, BoardView>,
  validBoardIds: Iterable<string>,
): Record<string, BoardView> {
  const valid = new Set(validBoardIds);
  const next = Object.fromEntries(
    Object.entries(viewByBoard).filter(([boardId]) => valid.has(boardId)),
  );
  return Object.keys(next).length === Object.keys(viewByBoard).length ? viewByBoard : next;
}

/** Stale deep-link guard: a remembered board id that no longer exists. */
export function resolveLastBoardId(
  lastBoardId: string | null,
  validBoardIds: Iterable<string>,
): string | null {
  if (!lastBoardId) return null;
  for (const boardId of validBoardIds) if (boardId === lastBoardId) return lastBoardId;
  return null;
}

/* ------------------------------------------------------------------ */
/* /inbox                                                              */
/* ------------------------------------------------------------------ */

export const NOTIFICATION_FILTER_VALUES: readonly NotificationFilter[] = [
  "all",
  "unread",
  "assigned",
  "mentions",
  "comments",
  "updates",
];

export interface InboxParams {
  filter: NotificationFilter;
}

export const DEFAULT_INBOX_PARAMS: InboxParams = { filter: "all" };

export function parseInboxParams(input: string | URLSearchParams): InboxParams {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return { filter: readEnum(params.get("filter"), NOTIFICATION_FILTER_VALUES, "all") };
}

export function serializeInboxParams(value: Partial<InboxParams>): URLSearchParams {
  const merged = { ...DEFAULT_INBOX_PARAMS, ...value };
  const params = new URLSearchParams();
  if (merged.filter !== "all") params.set("filter", merged.filter);
  return params;
}

/* ------------------------------------------------------------------ */
/* /admin/users                                                        */
/* ------------------------------------------------------------------ */

export const ADMIN_USER_ROLES: readonly (Role | "all")[] = ["all", ...ROLES];
export const ADMIN_USER_STATUSES = ["all", "active", "inactive"] as const;
export type AdminUserStatus = (typeof ADMIN_USER_STATUSES)[number];

export interface AdminUsersParams {
  search: string;
  role: Role | "all";
  status: AdminUserStatus;
  page: number;
  pageSize: number;
}

export const DEFAULT_ADMIN_USERS_PARAMS: AdminUsersParams = {
  search: "",
  role: "all",
  status: "all",
  page: 1,
  pageSize: 10,
};

export function parseAdminUsersParams(input: string | URLSearchParams): AdminUsersParams {
  const params = typeof input === "string" ? new URLSearchParams(input) : input;
  return {
    search: params.get("q") ?? "",
    role: readEnum(params.get("role"), ADMIN_USER_ROLES, "all"),
    status: readEnum(params.get("status"), ADMIN_USER_STATUSES, "all"),
    page: readPositiveInt(params.get("page"), 1),
    pageSize: readPositiveInt(params.get("pageSize"), 10, 100),
  };
}

export function serializeAdminUsersParams(value: Partial<AdminUsersParams>): URLSearchParams {
  const merged = { ...DEFAULT_ADMIN_USERS_PARAMS, ...value };
  const params = new URLSearchParams();
  const search = merged.search.trim();
  if (search) params.set("q", search);
  if (merged.role !== "all") params.set("role", merged.role);
  if (merged.status !== "all") params.set("status", merged.status);
  if (merged.page !== 1) params.set("page", String(merged.page));
  if (merged.pageSize !== 10) params.set("pageSize", String(merged.pageSize));
  return params;
}

/* ------------------------------------------------------------------ */
/* Hooks                                                               */
/* ------------------------------------------------------------------ */

export interface UrlParamsHook<T> {
  params: T;
  setParams: (next: Partial<T>) => void;
}

function useUrlParams<T>(
  parse: (input: URLSearchParams) => T,
  serialize: (value: Partial<T>) => URLSearchParams,
): UrlParamsHook<T> {
  const [searchParams, setSearchParams] = useSearchParams();
  const params = useMemo(() => parse(searchParams), [parse, searchParams]);
  const setParams = useCallback(
    (next: Partial<T>) => {
      setSearchParams(serialize({ ...params, ...next }), { replace: true });
    },
    [params, serialize, setSearchParams],
  );
  return { params, setParams };
}

export function useBoardListParams(): UrlParamsHook<BoardListParams> {
  return useUrlParams(parseBoardListParams, serializeBoardListParams);
}

export function useBoardViewParams(): UrlParamsHook<BoardViewParams> {
  return useUrlParams(parseBoardViewParams, serializeBoardViewParams);
}

export function useInboxParams(): UrlParamsHook<InboxParams> {
  return useUrlParams(parseInboxParams, serializeInboxParams);
}

export function useAdminUsersParams(): UrlParamsHook<AdminUsersParams> {
  return useUrlParams(parseAdminUsersParams, serializeAdminUsersParams);
}
