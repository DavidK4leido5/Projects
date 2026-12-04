import { useState } from "react";
import { Loader2, Power, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Button } from "@/components/ui/button";
import { useInfiniteWorkspaceMembers } from "@/hooks/use-collab";
import { useDebouncedValue } from "@/hooks/use-debounced-value";
import { useInfiniteScroll } from "@/hooks/use-infinite-scroll";
import { usePermissions } from "@/hooks/use-permissions";
import { useUpdateUser } from "@/hooks/use-users";
import { useWorkspace } from "@/hooks/use-workspace";
import { ROLES, type Role } from "@/permissions/policy";
import type { Profile } from "@/types/collab";
import { MemberAvatar } from "./member-avatar";
import { MemberRoleBadge } from "./member-role-badge";

const ROLE_LABEL: Record<Role, string> = {
  ADMIN: "Admin",
  PROJECT_MANAGER: "Project manager",
  USER: "User",
};

interface GlobalMembersDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function WorkspaceMemberRow({
  member,
  isCurrentUser,
  isLastAdmin,
}: {
  member: Profile;
  isCurrentUser: boolean;
  isLastAdmin: boolean;
}) {
  const updateUser = useUpdateUser();
  const protectedAdmin = member.role === "ADMIN" && isLastAdmin;
  const lockReason = "A workspace must have at least one active admin.";

  function handleRoleChange(role: Role) {
    if (role === member.role || isCurrentUser) return;
    updateUser.mutate(
      { userId: member.id, input: { role } },
      {
        onSuccess: () => toast.success("User role updated"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the role"),
      },
    );
  }

  function toggleActive() {
    updateUser.mutate(
      { userId: member.id, input: { isActive: !member.isActive } },
      {
        onSuccess: () => toast.success(member.isActive ? "User deactivated" : "User reactivated"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the user"),
      },
    );
  }

  return (
    <li className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-muted/40">
      <MemberAvatar id={member.id} name={member.name} avatarUrl={member.avatarUrl} />
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="truncate text-[13px] font-medium text-foreground">{member.name}</span>
          {isCurrentUser ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">You</span>
          ) : null}
          {!member.isActive ? (
            <span className="shrink-0 text-[10px] text-muted-foreground">Inactive</span>
          ) : null}
          <MemberRoleBadge role={member.role} className="hidden shrink-0 sm:inline-flex" />
        </div>
        <p className="truncate text-[11px] text-muted-foreground">{member.email}</p>
      </div>

      <Select
        value={member.role}
        onValueChange={(value) => handleRoleChange(value as Role)}
        disabled={updateUser.isPending || protectedAdmin || isCurrentUser}
      >
        <SelectTrigger
          size="sm"
          className="h-7 w-[132px] shrink-0 bg-background"
          aria-label={"Workspace role for " + member.name}
          title={protectedAdmin ? lockReason : undefined}
        >
          {updateUser.isPending ? <Loader2 className="size-3 animate-spin" /> : null}
          <SelectValue>{(value) => ROLE_LABEL[value as Role]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {ROLE_LABEL[role]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="ghost"
        size="icon-xs"
        className="shrink-0 text-muted-foreground"
        aria-label={member.isActive ? "Deactivate " + member.name : "Activate " + member.name}
        title={
          protectedAdmin
            ? lockReason
            : isCurrentUser
              ? "You cannot deactivate yourself"
              : member.isActive
                ? "Deactivate user"
                : "Reactivate user"
        }
        disabled={updateUser.isPending || protectedAdmin || isCurrentUser}
        onClick={toggleActive}
      >
        {updateUser.isPending ? <Loader2 className="animate-spin" /> : <Power />}
      </Button>
    </li>
  );
}

function WorkspaceMembersBody() {
  const { currentUser } = useWorkspace();
  const { isAdmin } = usePermissions();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, 250);
  const query = useInfiniteWorkspaceMembers(debouncedSearch);
  const members = query.data?.pages.flatMap((page) => page.members) ?? [];
  const total = query.data?.pages[0]?.total ?? 0;
  const adminCount = query.data?.pages[0]?.activeAdminCount ?? 0;
  const sentinelRef = useInfiniteScroll<HTMLLIElement>(Boolean(query.hasNextPage), () => {
    if (!query.isFetchingNextPage) void query.fetchNextPage();
  });
  const loadMore = () => {
    if (query.hasNextPage && !query.isFetchingNextPage) void query.fetchNextPage();
  };

  if (!isAdmin) {
    return (
      <div className="p-6 text-center">
        <ShieldCheck className="mx-auto mb-2 size-5 text-muted-foreground" aria-hidden="true" />
        <p className="text-[12px] text-muted-foreground">
          Only workspace admins can manage workspace roles.
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-4 p-5">
      <div className="flex shrink-0 items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {total} {total === 1 ? "person" : "people"} in this workspace
        </p>
        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <ShieldCheck className="size-3" aria-hidden="true" />
          Admins only
        </span>
      </div>

      <div className="relative shrink-0">
        <Search
          className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search workspace members"
          aria-label="Search workspace members"
          className="h-8 pl-8 text-[12px]"
        />
      </div>

      <div
        className="min-h-0 flex-1 overflow-y-auto"
        aria-live="polite"
        onScroll={(event) => {
          const element = event.currentTarget;
          if (element.scrollHeight - element.scrollTop - element.clientHeight < 120) loadMore();
        }}
      >
        {query.isLoading ? (
          <GlobalMembersSkeleton />
        ) : query.isError ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 py-6 text-center">
            <p className="text-[12px] text-muted-foreground">Could not load workspace members.</p>
            <Button size="sm" variant="outline" onClick={() => void query.refetch()}>
              Retry
            </Button>
          </div>
        ) : members.length === 0 ? (
          <div className="flex h-full items-center justify-center px-2 text-center">
            <p className="text-[12px] text-muted-foreground">
              No workspace members match "{search.trim()}".
            </p>
          </div>
        ) : (
          <ul className="space-y-0.5" aria-label="Workspace members">
            {members.map((member) => (
              <WorkspaceMemberRow
                key={member.id}
                member={member}
                isCurrentUser={member.id === currentUser.id}
                isLastAdmin={member.role === "ADMIN" && adminCount === 1}
              />
            ))}
            <li ref={sentinelRef} aria-hidden="true" />
            {query.isFetchingNextPage ? (
              <li className="flex items-center justify-center gap-2 py-2 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Loading more members
              </li>
            ) : null}
          </ul>
        )}
      </div>

      <p className="flex shrink-0 items-start gap-1.5 border-t border-border/70 pt-3 text-[10px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        Role changes apply immediately. A workspace always keeps at least one active admin.
      </p>
    </div>
  );
}

function GlobalMembersSkeleton() {
  return (
    <div className="space-y-3 p-5" role="status" aria-label="Loading workspace members">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 px-2 py-2">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-32" />
            <Skeleton className="h-2.5 w-48" />
          </div>
          <Skeleton className="h-7 w-[132px]" />
        </div>
      ))}
    </div>
  );
}

export function GlobalMembersDialog({ open, onOpenChange }: GlobalMembersDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex h-[min(88dvh,640px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[540px]">
        <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Workspace members
          </DialogTitle>
          <DialogDescription className="text-xs">
            Everyone with access to the workspace. Only workspace admins can manage roles.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-hidden">
          {open ? <WorkspaceMembersBody /> : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const GlobalAdminMembersDialog = GlobalMembersDialog;
