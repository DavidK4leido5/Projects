import { useState } from "react";
import { ArrowUpDown, Search, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  BOARD_FILTER_OPTIONS,
  BOARD_SORT_OPTIONS,
  type BoardFilter,
  type BoardSort,
} from "./board-display";

interface BoardsFilterBarProps {
  filter: BoardFilter;
  counts: Record<BoardFilter, number>;
  onFilterChange: (filter: BoardFilter) => void;
  search: string;
  onSearchChange: (value: string) => void;
  sort: BoardSort;
  onSortChange: (sort: BoardSort) => void;
}

export function BoardsFilterBar({
  filter,
  counts,
  onFilterChange,
  search,
  onSearchChange,
  sort,
  onSortChange,
}: BoardsFilterBarProps) {
  const [searchExpanded, setSearchExpanded] = useState(false);

  return (
    <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
      <div className="-mx-3 flex snap-x gap-1.5 overflow-x-auto overscroll-x-contain px-3 pb-1 after:w-3 after:shrink-0 after:content-[''] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:mx-0 sm:px-0">
        {BOARD_FILTER_OPTIONS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              onClick={() => onFilterChange(option.value)}
              aria-pressed={active}
              className={cn(
                "inline-flex h-11 shrink-0 snap-start items-center gap-1.5 rounded-full px-3.5 text-xs font-medium whitespace-nowrap transition-colors sm:h-7",
                active
                  ? "bg-foreground text-background"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {option.label}
              <span
                className={cn(
                  "text-[11px] tabular-nums",
                  active ? "text-background/70" : "text-muted-foreground/70",
                )}
              >
                {counts[option.value]}
              </span>
            </button>
          );
        })}
      </div>

      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1 sm:hidden">
          {searchExpanded ? (
            <div className="relative">
              <Search
                className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                autoFocus
                value={search}
                onChange={(event) => onSearchChange(event.target.value)}
                placeholder="Search boards"
                aria-label="Search boards"
                className="h-11 w-full pr-8 pl-8 text-[13px]"
              />
              <button
                type="button"
                aria-label="Close search"
                onClick={() => {
                  setSearchExpanded(false);
                  onSearchChange("");
                }}
                className="absolute top-1/2 right-0.5 grid size-9 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="size-3.5" aria-hidden="true" />
              </button>
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-11"
              aria-label="Search boards"
              onClick={() => setSearchExpanded(true)}
            >
              <Search className="size-4" aria-hidden="true" />
            </Button>
          )}
        </div>

        <div className="relative hidden sm:block sm:w-[220px]">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            value={search}
            onChange={(event) => onSearchChange(event.target.value)}
            placeholder="Search boards"
            aria-label="Search boards"
            className="h-8 pr-8 pl-8 text-[13px]"
          />
          {search ? (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange("")}
              className="absolute top-1/2 right-0.5 grid size-7 -translate-y-1/2 place-items-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>

        <Select value={sort} onValueChange={(value) => value && onSortChange(value as BoardSort)}>
          <SelectTrigger
            aria-label="Sort boards"
            className="w-[158px] gap-1.5 text-xs data-[size=sm]:h-11 sm:w-[172px] sm:data-[size=sm]:h-8"
            size="sm"
          >
            <ArrowUpDown className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            <SelectValue>
              {(value) =>
                BOARD_SORT_OPTIONS.find((option) => option.value === value)?.label ?? "Sort"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent align="end">
            {BOARD_SORT_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
