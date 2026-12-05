import { useMemo, useState } from "react";
import { Check, Loader2, Search, UserPlus } from "lucide-react";
import { MemberAvatar } from "@/components/members/member-avatar";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Skeleton } from "@/components/ui/skeleton";
import { useInfiniteBoardMembers } from "@/hooks/use-collab";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { cn } from "@/lib/utils";
import type { Member } from "@/types/task";

interface AssigneePickerProps {
  boardId: string;
  value: Member[];
  onChange: (members: Member[]) => void;
  canAssignOthers: boolean;
  currentUser: Member;
  disabled?: boolean;
  className?: string;
}

function TriggerContent({ members }: { members: Member[] }) {
  if (members.length === 0) {
    return (
      <>
        <UserPlus className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="text-muted-foreground">Assign</span>
      </>
    );
  }

  return (
    <>
      <AvatarGroup members={members} max={3} />
      <span className="min-w-0 truncate text-muted-foreground">
        {members.length === 1 ? members[0]?.name : `${members.length} assigned`}
      </span>
    </>
  );
}

function MemberRow({
  member,
  selected,
  isCurrentUser,
  onToggle,
}: {
  member: Member;
  selected: boolean;
  isCurrentUser: boolean;
  onToggle: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      onClick={onToggle}
      className="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <MemberAvatar
        id={member.id}
        name={member.name}
        avatarUrl={member.avatarUrl}
        className="size-6"
      />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12px] font-medium text-foreground">
          {member.name}
          {isCurrentUser ? " (you)" : ""}
        </span>
        {member.email ? (
          <span className="block truncate text-[10px] text-muted-foreground">{member.email}</span>
        ) : null}
      </span>
      <Check
        className={cn("size-3.5 shrink-0", selected ? "opacity-100" : "opacity-0")}
        aria-hidden="true"
      />
    </button>
  );
}

function MemberResultsSkeleton() {
  return (
    <div className="space-y-1 p-1" role="status" aria-label="Loading board members">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-2 rounded-md px-2 py-1.5">
          <Skeleton className="size-6 rounded-full" />
          <div className="flex-1 space-y-1">
            <Skeleton className="h-3 w-28" />
            <Skeleton className="h-2.5 w-40" />
          </div>
        </div>
      ))}
    </div>
  );
}

/**
 * Board-scoped member search and multi-select list. Shared by the task
 * assignee picker and the board filter panel so both read the same membership
 * source instead of the workspace user directory.
 */
export function BoardMemberResults({
  boardId,
  members,
  currentUser,
  onToggle,
  autoFocus = true,
}: {
  boardId: string;
  members: Member[];
  currentUser: Member;
  onToggle: (member: Member) => void;
  autoFocus?: boolean;
}) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const query = useInfiniteBoardMembers(boardId, debouncedSearch);
  const results = useMemo(
    () =>
      (query.data?.pages.flatMap((page) => page.members) ?? [])
        .filter((member) => member.isActive)
        .map((member): Member => ({
          id: member.userId,
          name: member.name,
          email: member.email,
          avatarUrl: member.avatarUrl,
          role: member.role,
        })),
    [query.data],
  );
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  const sentinelRef = useInfiniteScroll<HTMLLIElement>(Boolean(query.hasNextPage), loadMore);

  return (
    <div className="flex flex-col">
      <div className="shrink-0 p-2 pb-1.5">
        <div className="relative">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            autoFocus={autoFocus}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search board members"
            aria-label="Search board members"
            className="h-8 pl-8 text-[12px]"
          />
        </div>
      </div>
      <div
        className="max-h-60 min-h-16 overflow-y-auto overscroll-contain p-1"
        aria-live="polite"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) loadMore();
        }}
      >
        {query.isLoading ? (
          <MemberResultsSkeleton />
        ) : query.isError ? (
          <div className="flex flex-col items-center gap-2 px-2 py-4 text-center">
            <p className="text-[12px] text-muted-foreground">Could not load board members.</p>
            <Button type="button" variant="outline" size="xs" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : results.length === 0 ? (
          <p className="px-2 py-4 text-center text-[12px] text-muted-foreground">
            {debouncedSearch.trim()
              ? `No board members match "${debouncedSearch.trim()}".`
              : "No active board members."}
          </p>
        ) : (
          <ul aria-label="Board members">
            {results.map((member) => (
              <li key={member.id}>
                <MemberRow
                  member={member}
                  selected={members.some((selected) => selected.id === member.id)}
                  isCurrentUser={member.id === currentUser.id}
                  onToggle={() => onToggle(member)}
                />
              </li>
            ))}
            <li ref={sentinelRef} aria-hidden="true" />
            {query.isFetchingNextPage ? (
              <li className="flex items-center justify-center gap-2 py-2 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Loading more
              </li>
            ) : null}
          </ul>
        )}
      </div>
    </div>
  );
}

function SelfAssign({
  currentUser,
  selected,
  onToggle,
}: {
  currentUser: Member;
  selected: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="p-1">
      <MemberRow member={currentUser} selected={selected} isCurrentUser onToggle={onToggle} />
      <p className="px-2 pt-1 pb-1.5 text-[10px] leading-relaxed text-muted-foreground">
        You can assign this task to yourself only.
      </p>
    </div>
  );
}

/**
 * Compact assignee picker. Shows a summary trigger and searches board members
 * server-side inside a popover. Non-admin users can only toggle themselves.
 */
export function AssigneePicker({
  boardId,
  value,
  onChange,
  canAssignOthers,
  currentUser,
  disabled = false,
  className,
}: AssigneePickerProps) {
  const [open, setOpen] = useState(false);
  // No local draft: the parent writes the desired set into the pending queue
  // synchronously, so value is already the optimistic selection. Rapid toggles
  // always read the latest value and only the last selection reaches the API.
  const selected = value;

  function toggle(member: Member) {
    if (!canAssignOthers && member.id !== currentUser.id) return;
    const alreadySelected = selected.some((item) => item.id === member.id);
    const next = alreadySelected
      ? selected.filter((item) => item.id !== member.id)
      : [...selected, member];
    onChange(next);
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        aria-label={value.length === 0 ? "Assign task" : "Edit assignees"}
        className={cn(
          "flex h-7 max-w-full items-center gap-1.5 rounded-md px-1 text-left text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 aria-expanded:bg-muted disabled:pointer-events-none disabled:opacity-50",
          className,
        )}
      >
        <TriggerContent members={selected} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72 gap-0 p-0">
        {open ? (
          canAssignOthers ? (
            <BoardMemberResults
              boardId={boardId}
              members={selected}
              currentUser={currentUser}
              onToggle={toggle}
            />
          ) : (
            <SelfAssign
              currentUser={currentUser}
              selected={selected.some((member) => member.id === currentUser.id)}
              onToggle={() => toggle(currentUser)}
            />
          )
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
