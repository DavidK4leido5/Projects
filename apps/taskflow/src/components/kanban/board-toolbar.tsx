import { ArrowUpDown, Filter, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { Member, TaskLabel } from "@/types/task";
import { FilterPanel } from "./filter-panel";
import { countActiveFilters, hasActiveFilters } from "./filters";
import type { BoardFilters, GroupKey, SortKey } from "./types";

const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "default", label: "Default order" },
  { value: "priority", label: "Priority" },
  { value: "due", label: "Due date" },
  { value: "title", label: "Title (A–Z)" },
  { value: "created", label: "Recently created" },
];

const GROUP_OPTIONS: Array<{ value: GroupKey; label: string }> = [
  { value: "status", label: "Status" },
  { value: "priority", label: "Priority" },
];

interface BoardToolbarProps {
  boardId: string;
  currentUser: Member;
  isPersonal?: boolean;
  search: string;
  onSearchChange: (value: string) => void;
  filters: BoardFilters;
  onFiltersChange: (filters: BoardFilters) => void;
  sort: SortKey;
  onSortChange: (sort: SortKey) => void;
  group: GroupKey;
  onGroupChange: (group: GroupKey) => void;
  members: Member[];
  labels: TaskLabel[];
  /** INTEGRATION: opens the create-task modal; persist through the create-task mutation. */
  onNewTask?: () => void;
  /** Prefetches the create-task modal chunk on hover/focus. */
  onNewTaskIntent?: () => void;
  canCreate?: boolean;
  className?: string;
}

export function BoardToolbar({
  boardId,
  currentUser,
  isPersonal = false,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  group,
  onGroupChange,
  members,
  labels,
  onNewTask,
  onNewTaskIntent,
  canCreate = true,
  className,
}: BoardToolbarProps) {
  const filterCount = countActiveFilters(filters);

  return (
    <div className={cn("flex flex-wrap items-center gap-1.5", className)}>
      <div className="relative">
        <Search
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-2 size-3.5 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search tasks"
          aria-label="Search tasks"
          className="h-8 w-44 rounded-lg border-border/70 bg-background pr-7 pl-7 text-[13px] md:w-52 [&::-webkit-search-cancel-button]:appearance-none"
        />
        {search ? (
          <button
            type="button"
            onClick={() => onSearchChange("")}
            aria-label="Clear search"
            className="absolute top-1/2 right-1.5 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      <Popover>
        <PopoverTrigger
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[13px] font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
            filterCount > 0 && "border-foreground/25 bg-muted",
          )}
        >
          <Filter className="size-3.5" aria-hidden="true" />
          Filter
          {filterCount > 0 ? (
            <span className="rounded-full bg-foreground px-1.5 text-[10px] font-semibold text-background tabular-nums">
              {filterCount}
            </span>
          ) : null}
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[320px] p-3">
          <FilterPanel
            boardId={boardId}
            isPersonal={isPersonal}
            filters={filters}
            onChange={onFiltersChange}
            members={members}
            currentUser={currentUser}
            labels={labels}
          />
        </PopoverContent>
      </Popover>

      <DropdownMenu>
        <DropdownMenuTrigger
          className={cn(
            "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[13px] font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50",
            (sort !== "default" || group !== "status") && "border-foreground/25 bg-muted",
          )}
        >
          <ArrowUpDown className="size-3.5" aria-hidden="true" />
          Ordering
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuLabel>Sort by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={sort}
            onValueChange={(value) => onSortChange(value as SortKey)}
          >
            {SORT_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
          <DropdownMenuSeparator />
          <DropdownMenuLabel>Group by</DropdownMenuLabel>
          <DropdownMenuRadioGroup
            value={group}
            onValueChange={(value) => onGroupChange(value as GroupKey)}
          >
            {GROUP_OPTIONS.map((option) => (
              <DropdownMenuRadioItem key={option.value} value={option.value}>
                {option.label}
              </DropdownMenuRadioItem>
            ))}
          </DropdownMenuRadioGroup>
        </DropdownMenuContent>
      </DropdownMenu>

      {canCreate && onNewTask ? (
        <Button
          type="button"
          onClick={onNewTask}
          onPointerEnter={onNewTaskIntent}
          onFocus={onNewTaskIntent}
          className="h-8 gap-1.5 rounded-lg bg-neutral-900 px-2.5 text-[13px] font-medium text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
        >
          <Plus className="size-3.5" aria-hidden="true" />
          New Task
        </Button>
      ) : null}
    </div>
  );
}

export function hasFilters(filters: BoardFilters, search: string) {
  return hasActiveFilters(filters, search);
}
