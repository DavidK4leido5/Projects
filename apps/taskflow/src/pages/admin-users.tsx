import { useState, type FormEvent } from "react";
import { useAdminUsersParams } from "@/lib/board-view-params";
import { useSearchDraft } from "@/components/boards/use-search-draft";
import { Plus, Search, ShieldCheck, Users } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/lib/api";
import { AccessDenied, RoleBadge } from "@/components/permissions";
import { EmptyState } from "@/components/shared/empty-state";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  useCreateUser,
  useDeleteUser,
  useUpdateUser,
  useUpdateUserBoards,
  useUsers,
} from "@/hooks/use-users";
import { usePermissions } from "@/hooks/use-permissions";
import { useWorkspace } from "@/hooks/use-workspace";
import { getAvatarGradient, getInitials } from "@/lib/task-utils";
import type { Role } from "@/permissions/policy";
import type { AdminUser } from "@/types/collab";

const USERS_PAGE_SIZE = 10;

const ROLE_OPTIONS: Array<{ value: Role; label: string }> = [
  { value: "ADMIN", label: "Admin" },
  { value: "PROJECT_MANAGER", label: "Project manager" },
  { value: "USER", label: "User" },
];

function roleLabel(role: Role): string {
  return ROLE_OPTIONS.find((option) => option.value === role)?.label ?? role;
}

function reportError(error: unknown, fallback: string) {
  if (error instanceof ApiError && (error.status === 403 || error.status === 404)) return;
  toast.error(error instanceof Error ? error.message : fallback);
}

function UserAvatar({ user }: { user: AdminUser }) {
  return (
    <Avatar size="sm" aria-hidden="true">
      <AvatarFallback
        className={`bg-gradient-to-br text-[10px] font-semibold ${getAvatarGradient(user.id)}`}
      >
        {getInitials(user.name || user.email)}
      </AvatarFallback>
    </Avatar>
  );
}

function UserSkeleton() {
  return (
    <div className="space-y-2 p-4">
      {Array.from({ length: 5 }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-lg border border-border/60 p-3">
          <Skeleton className="size-8 rounded-full" />
          <div className="flex-1 space-y-1.5">
            <Skeleton className="h-3 w-40" />
            <Skeleton className="h-2.5 w-56" />
          </div>
          <Skeleton className="h-6 w-20" />
        </div>
      ))}
    </div>
  );
}

interface CreateUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function CreateUserDialog({ open, onOpenChange }: CreateUserDialogProps) {
  const createUser = useCreateUser();
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("USER");

  function reset() {
    setEmail("");
    setName("");
    setPassword("");
    setRole("USER");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await createUser.mutateAsync({
        email: email.trim(),
        name: name.trim(),
        password,
        role,
      });
      toast.success("User created");
      reset();
      onOpenChange(false);
    } catch (error) {
      reportError(error, "Could not create the user");
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) reset();
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <form onSubmit={submit} className="space-y-4">
          <DialogHeader>
            <DialogTitle>Create user</DialogTitle>
            <DialogDescription>
              Create a workspace user. They can change the temporary password after signing in.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="new-user-name">Name</Label>
              <Input
                id="new-user-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Ada Lovelace"
                required
                maxLength={80}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-email">Email</Label>
              <Input
                id="new-user-email"
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="ada@example.com"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="new-user-password">Temporary password</Label>
              <Input
                id="new-user-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="At least 8 characters"
                minLength={8}
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label>Role</Label>
              <Select value={role} onValueChange={(value) => setRole(value as Role)}>
                <SelectTrigger className="w-full" aria-label="New user role">
                  <SelectValue>{(value: Role) => roleLabel(value)}</SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={createUser.isPending}>
              {createUser.isPending ? "Creating…" : "Create user"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

interface AssignBoardsDialogProps {
  user: AdminUser | null;
  onOpenChange: (open: boolean) => void;
}

function AssignBoardsDialog({ user, onOpenChange }: AssignBoardsDialogProps) {
  const { boards } = useWorkspace();
  const updateBoards = useUpdateUserBoards();
  const [selected, setSelected] = useState<string[]>(() =>
    (user?.boards ?? []).map((board) => board.id),
  );

  function toggle(boardId: string, checked: boolean) {
    setSelected((current) =>
      checked ? [...new Set([...current, boardId])] : current.filter((id) => id !== boardId),
    );
  }

  async function save() {
    if (!user) return;
    try {
      await updateBoards.mutateAsync({ userId: user.id, boardIds: selected });
      toast.success("Board access updated");
      onOpenChange(false);
    } catch (error) {
      reportError(error, "Could not update board access");
    }
  }

  return (
    <Dialog open={Boolean(user)} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Assign boards</DialogTitle>
          <DialogDescription>
            {user ? `Choose which boards ${user.name || user.email} can access.` : ""}
          </DialogDescription>
        </DialogHeader>
        <div className="max-h-[min(52dvh,420px)] space-y-1 overflow-y-auto">
          {boards.length === 0 ? (
            <p className="p-3 text-center text-[12px] text-muted-foreground">No boards yet.</p>
          ) : (
            boards.map((board) => (
              <label
                key={board.id}
                className="flex cursor-pointer items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-muted"
              >
                <Checkbox
                  checked={selected.includes(board.id)}
                  onCheckedChange={(checked) => toggle(board.id, checked === true)}
                />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[12px] font-medium">{board.name}</span>
                  <span className="block truncate text-[10px] text-muted-foreground">
                    {board.kind} board
                  </span>
                </span>
              </label>
            ))
          )}
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button type="button" onClick={() => void save()} disabled={updateBoards.isPending}>
            {updateBoards.isPending ? "Saving…" : "Save access"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminUsersPage() {
  const { currentUser } = useWorkspace();
  const { isAdmin } = usePermissions();
  const { params, setParams } = useAdminUsersParams();
  const searchDraft = useSearchDraft(
    params.search,
    (value) => setParams({ search: value, page: 1 }),
    250,
  );
  const [createOpen, setCreateOpen] = useState(false);
  const [assignUser, setAssignUser] = useState<AdminUser | null>(null);
  const page = params.page;
  const roleFilter = params.role;
  const statusFilter = params.status;
  const pageSize = params.pageSize || USERS_PAGE_SIZE;
  const usersQuery = useUsers({
    search: params.search,
    role: roleFilter,
    status: statusFilter,
    page,
    pageSize,
  });
  const updateUser = useUpdateUser();
  const deleteUser = useDeleteUser();
  const users = usersQuery.data?.users ?? [];
  const total = usersQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  function keepPageInRange() {
    if (users.length === 1 && page > 1) setParams({ page: page - 1 });
  }

  if (!isAdmin) {
    return (
      <AccessDenied
        title="Admins only"
        description="Only workspace admins can manage users and roles."
      />
    );
  }

  async function changeRole(user: AdminUser, role: Role) {
    if (user.id === currentUser.id) {
      toast.error("You cannot change your own role.");
      return;
    }
    if (!window.confirm(`Change ${user.name || user.email} to ${roleLabel(role)}?`)) return;
    try {
      await updateUser.mutateAsync({ userId: user.id, input: { role } });
      keepPageInRange();
      toast.success("Role updated");
    } catch (error) {
      reportError(error, "Could not update the role");
    }
  }

  async function changeActive(user: AdminUser, isActive: boolean) {
    if (user.id === currentUser.id) {
      toast.error("You cannot deactivate your own account.");
      return;
    }
    if (!window.confirm(`${isActive ? "Activate" : "Deactivate"} ${user.name || user.email}?`)) {
      return;
    }
    try {
      await updateUser.mutateAsync({ userId: user.id, input: { isActive } });
      keepPageInRange();
      toast.success(isActive ? "User activated" : "User deactivated");
    } catch (error) {
      reportError(error, "Could not update the user");
    }
  }

  async function removeUser(user: AdminUser) {
    if (user.id === currentUser.id) {
      toast.error("You cannot delete your own account.");
      return;
    }
    if (
      !window.confirm(`Deactivate ${user.name || user.email}? They will lose access immediately.`)
    )
      return;
    try {
      await deleteUser.mutateAsync(user.id);
      keepPageInRange();
      toast.success("User deactivated");
    } catch (error) {
      reportError(error, "Could not deactivate the user");
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 py-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight">
            <Users className="size-5 text-muted-foreground" aria-hidden="true" />
            Users
          </h1>
          <p className="mt-0.5 text-[12px] text-muted-foreground">
            Manage workspace roles, access, and account status.
          </p>
        </div>
        <Button type="button" onClick={() => setCreateOpen(true)} className="h-8 gap-1.5">
          <Plus className="size-3.5" aria-hidden="true" />
          Create user
        </Button>
      </div>

      <section className="overflow-hidden rounded-xl border border-border/80 bg-card">
        <div className="flex flex-wrap items-center gap-2 border-b border-border/70 p-3">
          <div className="relative min-w-[220px] flex-1">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              value={searchDraft.value}
              onChange={(event) => {
                searchDraft.setValue(event.target.value);
              }}
              placeholder="Search name or email"
              aria-label="Search users"
              className="h-8 pl-8 text-[12px]"
            />
          </div>
          <Select
            value={roleFilter}
            onValueChange={(value) => {
              setParams({ role: value as (typeof params)["role"], page: 1 });
            }}
          >
            <SelectTrigger size="sm" aria-label="Filter by role" className="min-w-[150px]">
              <SelectValue>
                {(value: string) => (value === "all" ? "All roles" : roleLabel(value as Role))}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All roles</SelectItem>
              {ROLE_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={statusFilter}
            onValueChange={(value) => {
              setParams({ status: value as (typeof params)["status"], page: 1 });
            }}
          >
            <SelectTrigger size="sm" aria-label="Filter by status" className="min-w-[130px]">
              <SelectValue>
                {(value: string) =>
                  value === "all" ? "All statuses" : value === "active" ? "Active" : "Inactive"
                }
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="active">Active</SelectItem>
              <SelectItem value="inactive">Inactive</SelectItem>
            </SelectContent>
          </Select>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {total} {total === 1 ? "user" : "users"}
          </span>
        </div>

        {usersQuery.isLoading ? (
          <UserSkeleton />
        ) : usersQuery.isError ? (
          <div className="flex flex-col items-center gap-2 p-8 text-center">
            <p className="text-[12px] text-muted-foreground">
              {usersQuery.error instanceof Error
                ? usersQuery.error.message
                : "Could not load users."}
            </p>
            <Button size="sm" variant="outline" onClick={() => void usersQuery.refetch()}>
              Retry
            </Button>
          </div>
        ) : users.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={
              total === 0 && !params.search && roleFilter === "all" && statusFilter === "all"
                ? "No users yet"
                : "No users match"
            }
            description={
              total === 0 && !params.search && roleFilter === "all" && statusFilter === "all"
                ? "Create the first workspace user to get started."
                : "Try a different search or filter."
            }
            className="py-10"
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[840px] border-collapse text-left">
              <thead>
                <tr className="border-b border-border/60 text-[10px] tracking-wide text-muted-foreground uppercase">
                  <th className="px-3 py-2 font-medium">User</th>
                  <th className="px-3 py-2 font-medium">Role</th>
                  <th className="px-3 py-2 font-medium">Status</th>
                  <th className="px-3 py-2 font-medium">Boards</th>
                  <th className="px-3 py-2 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody>
                {users.map((user) => {
                  const isSelf = user.id === currentUser.id;
                  return (
                    <tr key={user.id} className="border-b border-border/50 last:border-0">
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <UserAvatar user={user} />
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="truncate text-[12px] font-medium">
                                {user.name || "Unnamed user"}
                              </span>
                              <RoleBadge role={user.role} short />
                              {isSelf ? (
                                <span className="text-[10px] font-normal text-muted-foreground">
                                  You
                                </span>
                              ) : null}
                            </div>
                            <div className="truncate text-[10.5px] text-muted-foreground">
                              {user.email}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Select
                          value={user.role}
                          onValueChange={(value) => void changeRole(user, value as Role)}
                          disabled={isSelf || updateUser.isPending}
                        >
                          <SelectTrigger
                            size="sm"
                            className="w-[150px]"
                            aria-label={`Role for ${user.email}`}
                          >
                            <SelectValue>{(value: Role) => roleLabel(value)}</SelectValue>
                          </SelectTrigger>
                          <SelectContent>
                            {ROLE_OPTIONS.map((option) => (
                              <SelectItem key={option.value} value={option.value}>
                                {option.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={user.isActive}
                            onCheckedChange={(checked) => void changeActive(user, checked)}
                            disabled={isSelf || updateUser.isPending}
                            aria-label={`Active status for ${user.email}`}
                          />
                          <span className="text-[11px] text-muted-foreground">
                            {user.isActive ? "Active" : "Inactive"}
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex max-w-[260px] flex-wrap gap-1">
                          {(user.boards ?? []).length === 0 ? (
                            <span className="text-[11px] text-muted-foreground">No boards</span>
                          ) : (
                            <>
                              {(user.boards ?? []).slice(0, 3).map((board) => (
                                <span
                                  key={board.id}
                                  className="inline-flex h-5 items-center rounded-md bg-muted px-1.5 text-[10px] text-muted-foreground"
                                >
                                  {board.name}
                                </span>
                              ))}
                              {(user.boards ?? []).length > 3 ? (
                                <span className="text-[10px] text-muted-foreground">
                                  +{(user.boards ?? []).length - 3}
                                </span>
                              ) : null}
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 px-2 text-[11px]"
                            onClick={() => setAssignUser(user)}
                          >
                            Assign boards
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            className="h-7 px-2 text-[11px] text-destructive hover:text-destructive"
                            disabled={isSelf || deleteUser.isPending}
                            onClick={() => void removeUser(user)}
                          >
                            Deactivate
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!usersQuery.isLoading && !usersQuery.isError && total > 0 ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 px-3 py-2">
            <p className="text-[11px] text-muted-foreground tabular-nums">
              Page {page} of {totalPages} · {total} {total === 1 ? "user" : "users"}
            </p>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled={page <= 1 || usersQuery.isFetching}
                onClick={() => setParams({ page: Math.max(1, page - 1) })}
              >
                Previous
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 px-2 text-[11px]"
                disabled={page >= totalPages || usersQuery.isFetching}
                onClick={() => setParams({ page: Math.min(totalPages, page + 1) })}
              >
                Next
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <p className="text-[10.5px] text-muted-foreground">
        Roles are global. Board access is controlled separately through each board or the Assign
        boards action. A workspace always keeps at least one active admin.
      </p>

      <CreateUserDialog open={createOpen} onOpenChange={setCreateOpen} />
      <AssignBoardsDialog
        key={assignUser?.id ?? "none"}
        user={assignUser}
        onOpenChange={(open) => !open && setAssignUser(null)}
      />
    </div>
  );
}
