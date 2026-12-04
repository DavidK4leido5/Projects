import { format } from "date-fns";
import { Filter, Search, X } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { buttonVariants } from "@/components/ui/button";
import { DEFAULT_COMMENT_FILTERS, type CommentFilters } from "@/lib/collab-utils";
import { useCommentsUiStore, type CommentFilterKey } from "@/stores/comments-ui-store";
import { cn } from "@/lib/utils";
import type { CommentThread, Profile } from "@/types/collab";
import type { Task } from "@/types/task";
import { CommentSearch } from "./comment-search";
import { WatchersPopover } from "./watchers-popover";

const FILTER_OPTIONS: Array<{ key: CommentFilterKey; label: string }> = [
  { key: "comments", label: "Comments" },
  { key: "activity", label: "Activity" },
  { key: "mentions", label: "Mentions of me" },
  { key: "assigned", label: "Assigned to me" },
  { key: "attachments", label: "With attachments" },
  { key: "unresolved", label: "Unresolved only" },
];

interface CommentsHeaderProps {
  task: Task;
  thread: CommentThread;
  members: Profile[];
  currentUserId: string;
  searchOpen: boolean;
  onToggleSearch: () => void;
  onClose: () => void;
}

export function CommentsHeader({
  task,
  thread,
  members,
  currentUserId,
  searchOpen,
  onToggleSearch,
  onClose,
}: CommentsHeaderProps) {
  const filters = useCommentsUiStore((state) => state.filters);
  const setFilter = useCommentsUiStore((state) => state.setFilter);
  const search = useCommentsUiStore((state) => state.search);
  const setSearch = useCommentsUiStore((state) => state.setSearch);

  const hasActiveFilters = (
    Object.keys(DEFAULT_COMMENT_FILTERS) as Array<keyof CommentFilters>
  ).some((key) => filters[key] !== DEFAULT_COMMENT_FILTERS[key]);

  function toggleSearch() {
    if (searchOpen) setSearch("");
    onToggleSearch();
  }

  return (
    <header className="shrink-0 border-b border-border/70">
      <div className="flex items-center gap-2 px-4 pt-3 pb-2">
        <div className="min-w-0 flex-1">
          <h2 className="text-[13px] font-semibold text-foreground">Comments</h2>
          <p className="mt-0.5 text-[10px] text-muted-foreground">
            Created {format(new Date(task.createdAt), "MMM d, yyyy")}
          </p>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={toggleSearch}
            aria-label={searchOpen ? "Close search" : "Search comments"}
            aria-expanded={searchOpen}
            title="Search comments"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <Search className="size-3.5" aria-hidden="true" />
          </button>
          <WatchersPopover
            taskId={task.id}
            thread={thread}
            members={members}
            currentUserId={currentUserId}
          />
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label="Filter comments"
              title="Filter"
              className={cn(
                buttonVariants({ variant: "ghost", size: "icon-sm" }),
                "relative text-muted-foreground",
              )}
            >
              <Filter className="size-3.5" aria-hidden="true" />
              {hasActiveFilters ? (
                <span className="absolute top-1 right-1 size-1.5 rounded-full bg-primary" />
              ) : null}
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>Show</DropdownMenuLabel>
              {FILTER_OPTIONS.map((option) => (
                <DropdownMenuCheckboxItem
                  key={option.key}
                  checked={filters[option.key]}
                  onCheckedChange={(checked) => setFilter(option.key, checked)}
                >
                  {option.label}
                </DropdownMenuCheckboxItem>
              ))}
              <DropdownMenuSeparator />
              <DropdownMenuLabel className="font-normal text-[10px]">
                Activity is hidden when a comment-specific filter is active.
              </DropdownMenuLabel>
            </DropdownMenuContent>
          </DropdownMenu>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comments"
            title="Close"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>
      </div>
      {searchOpen ? (
        <CommentSearch
          value={search}
          onChange={setSearch}
          onClose={() => {
            setSearch("");
            onToggleSearch();
          }}
        />
      ) : null}
    </header>
  );
}
