import { Suspense, useMemo, useState } from "react";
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
  useBoardMembers,
  useRemoveBoardMember,
  useWorkspaceMembers,
} from "@/hooks/use-collab";
import { usePermissions } from "@/hooks/use-permissions";
import { useWorkspace } from "@/hooks/use-workspace";
import { ACTIONS } from "@/permissions/policy";
import type { BoardMembership } from "@/types/collab";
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
  const pending = removeMember.isPending;

  function handleRemove() {
    if (!window.confirm("Remove " + membership.name + " from this board?")) return;
    removeMember.mutate(
      { boardId, userId: membership.userId },
      {
        onSuccess: () => toast.success(membership.name + " removed from the board"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not remove the member"),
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
          disabled={pending}
          onClick={handleRemove}
        >
          {pending ? <Loader2 className="animate-spin" /> : <Trash2 />}
        </Button>
      ) : null}
    </li>
  );
}

function AddMemberSection({ boardId, members }: { boardId: string; members: BoardMembership[] }) {
  const workspaceMembers = useWorkspaceMembers();
  const addMember = useAddBoardMember();
  const { isAdmin } = usePermissions();
  const [search, setSearch] = useState("");

  const memberIds = useMemo(() => new Set(members.map((member) => member.userId)), [members]);
  const candidates = useMemo(
    () =>
      workspaceMembers.filter(
        (member) =>
          !memberIds.has(member.id) && member.isActive && (isAdmin || member.role !== "ADMIN"),
      ),
    [isAdmin, memberIds, workspaceMembers],
  );
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return candidates;
    return candidates.filter(
      (member) =>
        member.name.toLowerCase().includes(query) || member.email.toLowerCase().includes(query),
    );
  }, [candidates, search]);

  function handleAdd(userId: string) {
    addMember.mutate(
      { boardId, input: { userId } },
      {
        onSuccess: () => toast.success("Member added to the board"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not add the member"),
      },
    );
  }

  return (
    <section className="border-t border-border/70 pt-4" aria-labelledby="add-board-member-title">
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

      {candidates.length === 0 ? (
        <p className="mt-2 px-2 py-3 text-[12px] text-muted-foreground">
          Everyone eligible is already on this board.
        </p>
      ) : filtered.length === 0 ? (
        <p className="mt-2 px-2 py-3 text-[12px] text-muted-foreground">
          No workspace members match "{search.trim()}".
        </p>
      ) : (
        <ul
          className="mt-1 max-h-52 overflow-y-auto"
          aria-label="Workspace members available to add"
        >
          {filtered.map((member) => {
            const adding = addMember.isPending && addMember.variables?.input.userId === member.id;
            return (
              <li
                key={member.id}
                className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 hover:bg-muted/40"
              >
                <MemberAvatar
                  id={member.id}
                  name={member.name}
                  avatarUrl={member.avatarUrl}
                  className="size-7"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[12px] font-medium text-foreground">{member.name}</p>
                  <p className="truncate text-[10px] text-muted-foreground">{member.email}</p>
                </div>
                <MemberRoleBadge role={member.role} className="hidden sm:inline-flex" />
                <Button
                  type="button"
                  variant="outline"
                  size="xs"
                  className="shrink-0 gap-1"
                  disabled={addMember.isPending}
                  aria-label={"Add " + member.name + " to board"}
                  onClick={() => handleAdd(member.id)}
                >
                  {adding ? <Loader2 className="animate-spin" /> : <UserPlus />}
                  Add
                </Button>
              </li>
            );
          })}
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
  const members = useBoardMembers(boardId);
  const { currentUser } = useWorkspace();
  const { can } = usePermissions();
  const canManage = canManageProp ?? can(ACTIONS.boardMembersManage, { boardId, isMember: true });

  return (
    <div className="space-y-4 p-5">
      <section aria-labelledby="board-members-title">
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3
            id="board-members-title"
            className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase"
          >
            Members
          </h3>
          <span className="text-[11px] text-muted-foreground">
            {members.length} {members.length === 1 ? "person" : "people"}
          </span>
        </div>
        {members.length === 0 ? (
          <p className="px-2 py-3 text-[12px] text-muted-foreground">
            No members on {boardName} yet.
          </p>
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
          </ul>
        )}
      </section>

      {canManage ? (
        <Suspense fallback={<AddMemberSkeleton />}>
          <AddMemberSection boardId={boardId} members={members} />
        </Suspense>
      ) : null}
    </div>
  );
}

function AddMemberSkeleton() {
  return (
    <div
      className="space-y-2 border-t border-border/70 pt-4"
      role="status"
      aria-label="Loading workspace members"
    >
      <Skeleton className="h-3 w-24" />
      <Skeleton className="h-8 w-full" />
      <Skeleton className="h-9 w-full" />
    </div>
  );
}

function MembersDialogSkeleton() {
  return (
    <div className="space-y-3 p-5" role="status" aria-label="Loading board members">
      {Array.from({ length: 4 }).map((_, index) => (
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
      <DialogContent className="flex max-h-[min(88dvh,720px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[560px]">
        <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Board members
          </DialogTitle>
          <DialogDescription className="text-xs">
            Manage who can access and work on {boardName}.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <Suspense fallback={<MembersDialogSkeleton />}>
              <BoardMembersBody boardId={boardId} boardName={boardName} canManageProp={canManage} />
            </Suspense>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
