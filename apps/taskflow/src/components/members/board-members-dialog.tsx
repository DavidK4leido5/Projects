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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  useAddBoardMember,
  useBoardMembers,
  useRemoveBoardMember,
  useUpdateBoardMember,
  useWorkspaceMembers,
} from "@/hooks/use-collab";
import { useWorkspace } from "@/hooks/use-workspace";
import type { BoardMembership, BoardRole } from "@/types/collab";
import { MemberAvatar } from "./member-avatar";
import { MemberRoleBadge } from "./member-role-badge";

const BOARD_ROLES: BoardRole[] = ["admin", "member", "viewer"];

const ROLE_LABEL: Record<BoardRole, string> = {
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

interface BoardMembersDialogProps {
  boardId: string;
  boardName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canManage?: boolean;
}

function roleOptions() {
  return BOARD_ROLES.map((role) => (
    <SelectItem key={role} value={role}>
      {ROLE_LABEL[role]}
    </SelectItem>
  ));
}

function MemberRow({
  boardId,
  membership,
  canManage,
  isLastAdmin,
  isCurrentUser,
}: {
  boardId: string;
  membership: BoardMembership;
  canManage: boolean;
  isLastAdmin: boolean;
  isCurrentUser: boolean;
}) {
  const updateMember = useUpdateBoardMember();
  const removeMember = useRemoveBoardMember();
  const pending = updateMember.isPending || removeMember.isPending;
  const locked = isLastAdmin && canManage;
  const lockReason = isLastAdmin ? "A board must have at least one admin." : undefined;

  function handleRoleChange(role: BoardRole) {
    if (role === membership.role) return;
    updateMember.mutate(
      { boardId, userId: membership.userId, role },
      {
        onSuccess: () => toast.success("Member role updated"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the member"),
      },
    );
  }

  function handleRemove() {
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
        </div>
        <p className="truncate text-[11px] text-muted-foreground">{membership.email}</p>
      </div>

      {canManage ? (
        <Select
          value={membership.role}
          onValueChange={(value) => handleRoleChange(value as BoardRole)}
          disabled={pending || locked}
        >
          <SelectTrigger
            size="sm"
            className="h-7 w-[96px] shrink-0 bg-background"
            aria-label={"Role for " + membership.name}
            title={lockReason}
          >
            <SelectValue>{(value) => ROLE_LABEL[value as BoardRole]}</SelectValue>
          </SelectTrigger>
          <SelectContent>{roleOptions()}</SelectContent>
        </Select>
      ) : (
        <MemberRoleBadge role={membership.role} />
      )}

      {canManage ? (
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          className="shrink-0 text-muted-foreground hover:text-destructive"
          aria-label={"Remove " + membership.name + " from board"}
          title={locked ? lockReason : "Remove " + membership.name}
          disabled={pending || locked}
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
  const [search, setSearch] = useState("");
  const [role, setRole] = useState<BoardRole>("member");

  const memberIds = useMemo(() => new Set(members.map((member) => member.userId)), [members]);
  const candidates = useMemo(
    () => workspaceMembers.filter((member) => !memberIds.has(member.id)),
    [memberIds, workspaceMembers],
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
      { boardId, input: { userId, role } },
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
        <Select value={role} onValueChange={(value) => setRole(value as BoardRole)}>
          <SelectTrigger
            size="sm"
            className="h-7 w-[96px] bg-background"
            aria-label="Role for new member"
          >
            <SelectValue>{(value) => ROLE_LABEL[value as BoardRole]}</SelectValue>
          </SelectTrigger>
          <SelectContent>{roleOptions()}</SelectContent>
        </Select>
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
          Everyone in the workspace is already on this board.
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
                {member.role === "admin" ? (
                  <MemberRoleBadge role="admin" global className="hidden sm:inline-flex" />
                ) : null}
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
  const { boards, currentUser } = useWorkspace();
  const board = boards.find((item) => item.id === boardId);
  const canManage = canManageProp ?? board?.role === "admin";
  const adminCount = members.filter((member) => member.role === "admin").length;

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
                isLastAdmin={membership.role === "admin" && adminCount === 1}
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
          <Skeleton className="h-7 w-[96px]" />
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
