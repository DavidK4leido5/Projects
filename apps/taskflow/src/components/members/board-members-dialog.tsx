import { useState } from "react";
import { Loader2, Search, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAddBoardMember,
  useInfiniteBoardMemberCandidates,
  useInfiniteBoardMembers,
  useRemoveBoardMember,
} from "@/hooks/use-collab";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { usePermissions } from "@/hooks/use-permissions";
import { useWorkspace } from "@/hooks/use-workspace";
import { ACTIONS } from "@/permissions/policy";
import type { BoardMembership, Profile } from "@/types/collab";
import { MemberAvatar } from "./member-avatar";
import { MemberRoleBadge } from "./member-role-badge";

interface BoardMembersDialogProps {
  boardId: string;
  boardName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage?: boolean;
}

function MemberRow({
  boardId,
  membership,
  canManage,
  isCurrentUser,
}: {
  boardId: string;
  membership: BoardMembership;
  canManage: boolean;
  isCurrentUser: boolean;
}) {
  const { can } = usePermissions();
  const removeMember = useRemoveBoardMember();
  const canRemove =
    canManage &&
    can(ACTIONS.boardMembersManage, {
      boardId,
      isMember: true,
      targetRole: membership.role,
    });

  function handleRemove() {
    if (!window.confirm("Remove " + membership.name + " from this board?")) return;
    removeMember.mutate(
      { boardId, userId: membership.userId },
      {
        // The hook owns the single error toast; this callback only confirms success.
        onSuccess: () => toast.success(membership.name + " removed from the board"),
      },
    );
  }

  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 transition-colors hover:bg-muted/40">
      <MemberAvatar
        id={membership.userId}
        name={membership.name}
        avatarUrl={membership.avatarUrl}
      />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-foreground">
            {membership.name}
          </span>
          {isCurrentUser ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">You</span>
          ) : null}
          {!membership.isActive ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">Inactive</span>
          ) : null}
        </div>
        <p className="truncate text-[11px] text-muted-foreground">{membership.email}</p>
      </div>

      <MemberRoleBadge role={membership.role} />

      {canRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={"Remove " + membership.name + " from board"}
          title={"Remove " + membership.name}
          onClick={handleRemove}
        >
          <Trash2 />
        </Button>
      ) : null}
    </li>
  );
}

function CandidateRow({
  candidate,
  boardId,
  onAdded,
}: {
  candidate: Profile;
  boardId: string;
  /** Resets the add input as soon as the optimistic add is queued. */
  onAdded: () => void;
}) {
  const addMember = useAddBoardMember();

  function handleAdd() {
    addMember.mutate(
      { boardId, input: { userId: candidate.id } },
      {
        // The hook owns the single error toast; this callback only confirms success.
        onSuccess: () => toast.success("Member added to the board"),
      },
    );
    onAdded();
  }

  return (
    <li className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted/40">
      <MemberAvatar
        id={candidate.id}
        name={candidate.name}
        avatarUrl={candidate.avatarUrl}
        className="size-7"
      />
      <div className="min-w-0 flex-1">
        <p className="truncate text-[12px] font-medium text-foreground">{candidate.name}</p>
        <p className="truncate text-[10px] text-muted-foreground">{candidate.email}</p>
      </div>
      <MemberRoleBadge role={candidate.role} className="hidden sm:inline-flex" />
      <Button
        type="button"
        variant="outline"
        size="xs"
        className="shrink-0 gap-1"
        aria-label={"Add " + candidate.name + " to board"}
        onClick={handleAdd}
      >
        <UserPlus />
        Add
      </Button>
    </li>
  );
}

function AddMemberSection({ boardId }: { boardId: string }) {
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const query = useInfiniteBoardMemberCandidates(boardId, debouncedSearch);
  const candidates = query.data?.pages.flatMap((page) => page.members) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const sentinelRef = useInfiniteScroll<HTMLLIElement>(Boolean(query.hasNextPage), () => {
    if (!query.isFetchingNextPage) void query.fetchNextPage();
  });
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };
  // Adding is optimistic, so reset the add input the moment the request starts.
  const clearSearch = () => setSearch("");

  return (
    <section
      className="shrink-0 border-t border-border/70 pt-4"
      aria-labelledby="add-board-member-title"
    >
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3
          id="add-board-member-title"
          className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
        >
          Add member
        </h3>
        <span className="text-[10px] text-muted-foreground">Active workspace users only</span>
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search workspace members"
          aria-label="Search workspace members to add"
          className="h-8 pl-8 text-[12px]"
        />
      </div>

      {query.isLoading ? (
        <div className="space-y-2 pt-2" role="status" aria-label="Loading workspace members">
          <Skeleton className="h-9 w-full" />
          <Skeleton className="h-9 w-full" />
        </div>
      ) : query.isError ? (
        <p className="mt-2 px-2 py-3 text-[12px] text-muted-foreground">
          Could not load workspace members.
        </p>
      ) : candidates.length === 0 ? (
        <p className="mt-2 px-2 py-3 text-[12px] text-muted-foreground">
          {total === 0 && !search.trim()
            ? "Everyone eligible is already on this board."
            : 'No workspace members match "' + search.trim() + '".'}
        </p>
      ) : (
        <ul
          className="mt-1 max-h-[min(28dvh,200px)] overflow-y-auto"
          aria-label="Workspace members available to add"
          onScroll={(event) => {
            const element = event.currentTarget;
            if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) loadMore();
          }}
        >
          {candidates.map((candidate) => (
            <CandidateRow
              key={candidate.id}
              candidate={candidate}
              boardId={boardId}
              onAdded={clearSearch}
            />
          ))}
          <li ref={sentinelRef} aria-hidden="true" />
          {query.isFetchingNextPage ? (
            <li className="flex items-center justify-center gap-2 py-2 text-[10px] text-muted-foreground">
              <Loader2 className="size-3 animate-spin" /> Loading more
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}

function BoardMembersBody({
  boardId,
  boardName,
  canManageProp,
}: {
  boardId: string;
  boardName: string;
  canManageProp?: boolean;
}) {
  const { currentUser } = useWorkspace();
  const { can } = usePermissions();
  const canManage = canManageProp ?? can(ACTIONS.boardMembersManage, { boardId, isMember: true });
  const query = useInfiniteBoardMembers(boardId, "");
  const members = query.data?.pages.flatMap((page) => page.members) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const sentinelRef = useInfiniteScroll<HTMLLIElement>(Boolean(query.hasNextPage), () => {
    if (!query.isFetchingNextPage) void query.fetchNextPage();
  });
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5">
      <section aria-labelledby="board-members-title" className="flex min-h-0 flex-1 flex-col">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3
            id="board-members-title"
            className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Members
          </h3>
          <span className="text-[11px] text-muted-foreground">
            {total} {total === 1 ? "person" : "people"}
          </span>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-auto"
          onScroll={(event) => {
            const element = event.currentTarget;
            if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) loadMore();
          }}
          aria-live="polite"
        >
          {query.isLoading ? (
            <MembersDialogSkeleton />
          ) : query.isError ? (
            <div className="flex h-full items-center justify-center px-2 text-center">
              <p className="text-[12px] text-muted-foreground">Could not load board members.</p>
            </div>
          ) : members.length === 0 ? (
            <div className="flex h-full items-center justify-center px-2 text-center">
              <p className="text-[12px] text-muted-foreground">No members on {boardName} yet.</p>
            </div>
          ) : (
            <ul className="space-y-0.5" aria-label={"Members of " + boardName}>
              {members.map((membership) => (
                <MemberRow
                  key={membership.userId}
                  boardId={boardId}
                  membership={membership}
                  canManage={canManage}
                  isCurrentUser={membership.userId === currentUser.id}
                />
              ))}
              <li ref={sentinelRef} aria-hidden="true" />
              {query.isFetchingNextPage ? (
                <li className="flex items-center justify-center gap-2 py-2 text-[10px] text-muted-foreground">
                  <Loader2 className="size-3 animate-spin" /> Loading more
                </li>
              ) : null}
            </ul>
          )}
        </div>
      </section>

      {canManage ? <AddMemberSection boardId={boardId} /> : null}
    </div>
  );
}

function MembersDialogSkeleton() {
  return (
    <div className="space-y-3 py-2" role="status" aria-label="Loading board members">
      {Array.from({ length: 6 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-2.5 w-44" />
          </div>
          <Skeleton className="h-5 w-16" />
        </div>
      ))}
    </div>
  );
}

export function BoardMembersDialog({
  boardId,
  boardName,
  open,
  onOpenChange,
  canManage,
}: BoardMembersDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(88dvh,720px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
        <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Board members
          </DialogTitle>
          <DialogDescription className="text-xs">
            Manage who can access and work on {boardName}.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          {open ? (
            <BoardMembersBody boardId={boardId} boardName={boardName} canManageProp={canManage} />
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
