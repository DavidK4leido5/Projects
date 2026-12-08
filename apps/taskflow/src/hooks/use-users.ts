import {
  useMutation,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { useCallback } from "react";
import {
  createUser,
  deleteUser,
  setUserBoards,
  updateUser,
  type CreateUserInput,
  type MemberPage,
  type UpdateUserInput,
  type UserPage,
  type UserQuery,
} from "@/lib/collab-api";
import { createTempId } from "@/lib/optimistic";
import { invalidateUsers, invalidateWorkspaceMembers } from "@/lib/query-invalidation";
import { queryKeys, usersQueryOptions } from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";
import type { AdminUser, Profile } from "@/types/collab";

/** Root key alias for invalidation call sites. */
export const usersKey = queryKeys.usersRoot;

type CachedQuery = [QueryKey, unknown];
type MembersData = InfiniteData<MemberPage, number>;

interface SnapshotContext {
  snapshot: CachedQuery[];
}

interface CreateContext extends SnapshotContext {
  tempId: string;
}

function useUserInvalidator() {
  const client = useQueryClient();
  return useCallback(() => {
    invalidateUsers(client);
    invalidateWorkspaceMembers(client);
  }, [client]);
}

/**
 * Optimistic cache helpers. Both screens that mutate users (admin table and the
 * workspace members sheet) read different caches, so every user change is
 * mirrored into the users pages and into both workspace-member cache shapes.
 * Each mutation snapshots those caches and restores them when the request fails.
 */
function snapshotUserCaches(client: QueryClient): CachedQuery[] {
  return [
    ...client.getQueriesData({ queryKey: queryKeys.usersRoot }),
    ...client.getQueriesData({ queryKey: queryKeys.workspaceMembersRoot }),
  ];
}

function restoreUserCaches(client: QueryClient, snapshot: CachedQuery[]): void {
  for (const [key, data] of snapshot) client.setQueryData(key, data);
}

async function cancelUserQueries(client: QueryClient): Promise<void> {
  await Promise.all([
    client.cancelQueries({ queryKey: queryKeys.usersRoot }),
    client.cancelQueries({ queryKey: queryKeys.workspaceMembersRoot }),
  ]);
}

function userQueryFromKey(key: QueryKey): UserQuery | null {
  const query = key[2];
  return query && typeof query === "object" ? (query as UserQuery) : null;
}

function userMatchesQuery(user: AdminUser, query: UserQuery): boolean {
  const search = query.search.trim().toLowerCase();
  if (
    search &&
    !user.name.toLowerCase().includes(search) &&
    !user.email.toLowerCase().includes(search)
  ) {
    return false;
  }
  if (query.role !== "all" && user.role !== query.role) return false;
  if (query.status === "active") return user.isActive;
  if (query.status === "inactive") return !user.isActive;
  return true;
}

function memberMatchesSearch(member: Profile, search: string): boolean {
  const needle = search.trim().toLowerCase();
  return (
    !needle ||
    member.name.toLowerCase().includes(needle) ||
    member.email.toLowerCase().includes(needle)
  );
}

function sortMembers(members: Profile[]): Profile[] {
  return members.sort((a, b) => a.name.localeCompare(b.name) || a.email.localeCompare(b.email));
}

function toProfile(user: AdminUser): Profile {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    avatarUrl: user.avatarUrl,
    role: user.role,
    isActive: user.isActive,
  };
}

function updateUserPages(
  client: QueryClient,
  update: (user: AdminUser, query: UserQuery) => AdminUser | null,
): void {
  for (const [key, data] of client.getQueriesData<UserPage>({ queryKey: queryKeys.usersRoot })) {
    if (!data) continue;
    const query = userQueryFromKey(key);
    if (!query) continue;
    let removed = 0;
    let changed = false;
    const users: AdminUser[] = [];
    for (const user of data.users) {
      const next = update(user, query);
      if (next !== user) changed = true;
      if (next) users.push(next);
      else removed += 1;
    }
    if (!changed) continue;
    client.setQueryData<UserPage>(key, {
      ...data,
      users,
      total: Math.max(0, data.total - removed),
    });
  }
}

function updateMemberList(
  members: Profile[],
  update: (member: Profile) => Profile | null,
): { members: Profile[]; changed: boolean; removed: number; adminDelta: number } {
  let changed = false;
  const next: Profile[] = [];
  for (const member of members) {
    const updated = update(member);
    if (updated !== member) changed = true;
    if (updated) next.push(updated);
  }
  return {
    members: next,
    changed,
    removed: members.length - next.length,
    adminDelta:
      next.filter((member) => member.role === "ADMIN").length -
      members.filter((member) => member.role === "ADMIN").length,
  };
}

function updateMembersCaches(
  client: QueryClient,
  update: (member: Profile) => Profile | null,
): void {
  for (const [key, data] of client.getQueriesData({
    queryKey: queryKeys.workspaceMembersRoot,
  })) {
    if (!data) continue;
    if (Array.isArray(data)) {
      const result = updateMemberList(data as Profile[], update);
      if (result.changed) client.setQueryData<Profile[]>(key, result.members);
      continue;
    }
    const infinite = data as MembersData;
    if (!Array.isArray(infinite.pages) || infinite.pages.length === 0) continue;
    let changed = false;
    let removed = 0;
    let adminDelta = 0;
    const pages = infinite.pages.map((page) => {
      const result = updateMemberList(page.members, update);
      changed = changed || result.changed;
      removed += result.removed;
      adminDelta += result.adminDelta;
      return result.changed ? { ...page, members: result.members } : page;
    });
    if (!changed) continue;
    const total = Math.max(0, infinite.pages[0].total - removed);
    const activeAdminCount = (infinite.pages[0].activeAdminCount ?? 0) + adminDelta;
    client.setQueryData<MembersData>(key, {
      ...infinite,
      pages: pages.map((page) => ({ ...page, total, activeAdminCount })),
    });
  }
}

function applyUserUpdate(client: QueryClient, userId: string, input: UpdateUserInput): void {
  updateUserPages(client, (user, query) => {
    if (user.id !== userId) return user;
    const next: AdminUser = {
      ...user,
      ...(input.role === undefined ? {} : { role: input.role }),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
    };
    return userMatchesQuery(next, query) ? next : null;
  });
  updateMembersCaches(client, (member) => {
    if (member.id !== userId) return member;
    // The members list only holds active people, so a deactivation removes it.
    if (input.isActive === false) return null;
    return {
      ...member,
      ...(input.role === undefined ? {} : { role: input.role }),
      ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
    };
  });
}

interface CachedBoard {
  id: string;
  name: string;
}

function resolveBoards(
  client: QueryClient,
  boardIds: string[],
): Array<{ id: string; name: string }> {
  const names = new Map<string, string>();
  for (const [, data] of client.getQueriesData<{ boards?: CachedBoard[] }>({
    queryKey: queryKeys.workspaceRoot,
  })) {
    for (const board of data?.boards ?? []) names.set(board.id, board.name);
  }
  return boardIds.map((id) => ({ id, name: names.get(id) ?? id }));
}

function applyUserBoards(
  client: QueryClient,
  userId: string,
  boards: Array<{ id: string; name: string }>,
): void {
  updateUserPages(client, (user) => (user.id === userId ? { ...user, boards } : user));
}

function addUserToCaches(client: QueryClient, user: AdminUser): void {
  for (const [key, data] of client.getQueriesData<UserPage>({ queryKey: queryKeys.usersRoot })) {
    if (!data) continue;
    const query = userQueryFromKey(key);
    if (!query || !userMatchesQuery(user, query)) continue;
    if (data.page !== 1) {
      client.setQueryData<UserPage>(key, { ...data, total: data.total + 1 });
      continue;
    }
    const users = [user, ...data.users.filter((existing) => existing.id !== user.id)].slice(
      0,
      data.pageSize,
    );
    client.setQueryData<UserPage>(key, { ...data, users, total: data.total + 1 });
  }
  addMemberToCaches(client, toProfile(user));
}

function addMemberToCaches(client: QueryClient, member: Profile): void {
  for (const [key, data] of client.getQueriesData({
    queryKey: queryKeys.workspaceMembersRoot,
  })) {
    if (!data) continue;
    if (Array.isArray(data)) {
      const members = data as Profile[];
      if (members.some((existing) => existing.id === member.id)) continue;
      client.setQueryData<Profile[]>(key, sortMembers([...members, member]));
      continue;
    }
    const infinite = data as MembersData;
    if (!Array.isArray(infinite.pages) || infinite.pages.length === 0) continue;
    const search = typeof key[3] === "string" ? key[3] : "";
    if (!memberMatchesSearch(member, search)) continue;
    const [first, ...rest] = infinite.pages;
    const adminDelta = member.role === "ADMIN" ? 1 : 0;
    client.setQueryData<MembersData>(key, {
      ...infinite,
      pages: [{ ...first, members: sortMembers([member, ...first.members]) }, ...rest].map(
        (page) => ({
          ...page,
          total: page.total + 1,
          activeAdminCount: (page.activeAdminCount ?? 0) + adminDelta,
        }),
      ),
    });
  }
}

function removeUserFromCaches(client: QueryClient, userId: string): void {
  updateUserPages(client, (user) => (user.id === userId ? null : user));
  updateMembersCaches(client, (member) => (member.id === userId ? null : member));
}

function pendingUser(input: CreateUserInput, id: string): AdminUser {
  return {
    id,
    name: input.name,
    email: input.email,
    role: input.role,
    isActive: true,
    boards: [],
  };
}

export function useUsers(query: UserQuery) {
  const userId = useSessionUserId();
  return useQuery(usersQueryOptions(userId, query));
}

export function useCreateUser() {
  const client = useQueryClient();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: (input: CreateUserInput) => createUser(input),
    onMutate: async (input): Promise<CreateContext> => {
      await cancelUserQueries(client);
      const snapshot = snapshotUserCaches(client);
      const tempId = createTempId("user");
      addUserToCaches(client, pendingUser(input, tempId));
      return { snapshot, tempId };
    },
    onSuccess: (user, _input, context) => {
      if (!context) return;
      // Swap the placeholder row for the server row before the refetch lands.
      removeUserFromCaches(client, context.tempId);
      addUserToCaches(client, user);
    },
    onError: (_error, _input, context) => {
      if (context) restoreUserCaches(client, context.snapshot);
    },
    onSettled: invalidate,
  });
}

export function useUpdateUser() {
  const client = useQueryClient();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UpdateUserInput }) =>
      updateUser(userId, input),
    onMutate: async ({ userId, input }): Promise<SnapshotContext> => {
      await cancelUserQueries(client);
      const snapshot = snapshotUserCaches(client);
      applyUserUpdate(client, userId, input);
      return { snapshot };
    },
    onSuccess: (user) => {
      if (user) applyUserUpdate(client, user.id, { role: user.role, isActive: user.isActive });
    },
    onError: (_error, _variables, context) => {
      if (context) restoreUserCaches(client, context.snapshot);
    },
    onSettled: invalidate,
  });
}

export function useDeleteUser() {
  const client = useQueryClient();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async (userId: string) => {
      await deleteUser(userId);
    },
    onMutate: async (userId): Promise<SnapshotContext> => {
      await cancelUserQueries(client);
      const snapshot = snapshotUserCaches(client);
      // DELETE deactivates the account; keep the row and flip its status.
      applyUserUpdate(client, userId, { isActive: false });
      return { snapshot };
    },
    onError: (_error, _userId, context) => {
      if (context) restoreUserCaches(client, context.snapshot);
    },
    onSettled: invalidate,
  });
}

export function useUpdateUserBoards() {
  const client = useQueryClient();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: ({ userId, boardIds }: { userId: string; boardIds: string[] }) =>
      setUserBoards(userId, boardIds),
    onMutate: async ({ userId, boardIds }): Promise<SnapshotContext> => {
      await cancelUserQueries(client);
      const snapshot = snapshotUserCaches(client);
      applyUserBoards(client, userId, resolveBoards(client, boardIds));
      return { snapshot };
    },
    onError: (_error, _variables, context) => {
      if (context) restoreUserCaches(client, context.snapshot);
    },
    onSettled: invalidate,
  });
}

export const useSetUserBoards = useUpdateUserBoards;
