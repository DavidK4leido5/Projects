import { Suspense, useMemo, useState } from "react";
import { useUpdateWorkspaceMember } from "@/hooks/use-collab";
import { Loader2, Search, ShieldCheck } from "lucide-react";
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
import { useWorkspaceMembers } from "@/hooks/use-collab";
import { useWorkspace } from "@/hooks/use-workspace";
import type { Profile, WorkspaceRole } from "@/types/collab";
import { MemberAvatar } from "./member-avatar";
import { MemberRoleBadge } from "./member-role-badge";

const WORKSPACE_ROLES: WorkspaceRole[] = ["admin", "member"];

const ROLE_LABEL: Record<WorkspaceRole, string> = {
  admin: "Admin",
  member: "Member",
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
  const updateMember = useUpdateWorkspaceMember();
  const locked = isLastAdmin;
  const lockReason = "A workspace must have at least one admin.";

  function handleRoleChange(role: WorkspaceRole) {
    if (role === member.role) return;
    updateMember.mutate(
      { userId: member.id, role },
      {
        onSuccess: () => toast.success("Workspace role updated"),
        onError: (error) =>
          toast.error(error instanceof Error ? error.message : "Could not update the role"),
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
          <MemberRoleBadge role={member.role} global className="hidden shrink-0 sm:inline-flex" />
        </div>
        <p className="truncate text-[11px] text-muted-foreground">{member.email}</p>
      </div>
      <Select
        value={member.role}
        onValueChange={(value) => handleRoleChange(value as WorkspaceRole)}
        disabled={updateMember.isPending || locked}
      >
        <SelectTrigger
          size="sm"
          className="h-7 w-[104px] shrink-0 bg-background"
          aria-label={"Workspace role for " + member.name}
          title={locked ? lockReason : undefined}
        >
          {updateMember.isPending ? <Loader2 className="size-3 animate-spin" /> : null}
          <SelectValue>{(value) => ROLE_LABEL[value as WorkspaceRole]}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          {WORKSPACE_ROLES.map((role) => (
            <SelectItem key={role} value={role}>
              {ROLE_LABEL[role]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </li>
  );
}

function WorkspaceMembersBody() {
  const { currentUser } = useWorkspace();
  const members = useWorkspaceMembers();
  const [search, setSearch] = useState("");

  const adminCount = members.filter((member) => member.role === "admin").length;
  const filtered = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return members;
    return members.filter(
      (member) =>
        member.name.toLowerCase().includes(query) || member.email.toLowerCase().includes(query),
    );
  }, [members, search]);

  if (currentUser.role !== "admin") {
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
    <div className="space-y-4 p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] text-muted-foreground">
          {members.length} {members.length === 1 ? "person" : "people"} in this workspace
        </p>
        <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground">
          <ShieldCheck className="size-3" aria-hidden="true" />
          Admins only
        </span>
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
          aria-label="Search workspace members"
          className="h-8 pl-8 text-[12px]"
        />
      </div>

      {filtered.length === 0 ? (
        <p className="px-2 py-4 text-center text-[12px] text-muted-foreground">
          No workspace members match "{search.trim()}".
        </p>
      ) : (
        <ul
          className="max-h-[min(52dvh,420px)] space-y-0.5 overflow-y-auto"
          aria-label="Workspace members"
        >
          {filtered.map((member) => (
            <WorkspaceMemberRow
              key={member.id}
              member={member}
              isCurrentUser={member.id === currentUser.id}
              isLastAdmin={member.role === "admin" && adminCount === 1}
            />
          ))}
        </ul>
      )}

      <p className="flex items-start gap-1.5 border-t border-border/70 pt-3 text-[10px] leading-relaxed text-muted-foreground">
        <ShieldCheck className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
        Workspace role changes apply immediately. A workspace always keeps at least one admin.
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
          <Skeleton className="h-7 w-[104px]" />
        </div>
      ))}
    </div>
  );
}

export function GlobalMembersDialog({ open, onOpenChange }: GlobalMembersDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[min(88dvh,640px)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[520px]">
        <DialogHeader className="shrink-0 border-b border-border/70 px-5 py-4">
          <DialogTitle className="text-[15px] font-semibold tracking-tight">
            Workspace members
          </DialogTitle>
          <DialogDescription className="text-xs">
            Everyone with access to the workspace. Only workspace admins can manage roles.
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {open ? (
            <Suspense fallback={<GlobalMembersSkeleton />}>
              <WorkspaceMembersBody />
            </Suspense>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export const GlobalAdminMembersDialog = GlobalMembersDialog;
