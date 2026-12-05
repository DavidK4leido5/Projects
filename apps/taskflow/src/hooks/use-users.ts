import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";
import {
  createUser,
  deleteUser,
  setUserBoards,
  updateUser,
  type CreateUserInput,
  type UpdateUserInput,
  type UserQuery,
} from "@/lib/collab-api";
import { invalidateUsers, invalidateWorkspaceMembers } from "@/lib/query-invalidation";
import { queryKeys, usersQueryOptions } from "@/lib/query-keys";
import { useSessionUserId } from "@/stores/session-store";

/** Root key alias for invalidation call sites. */
export const usersKey = queryKeys.usersRoot;

function useUserInvalidator() {
  const client = useQueryClient();
  return useCallback(() => {
    invalidateUsers(client);
    invalidateWorkspaceMembers(client);
  }, [client]);
}

export function useUsers(query: UserQuery) {
  const userId = useSessionUserId();
  return useQuery(usersQueryOptions(userId, query));
}

export function useCreateUser() {
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: (input: CreateUserInput) => createUser(input),
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: ({ userId, input }: { userId: string; input: UpdateUserInput }) =>
      updateUser(userId, input),
    onSuccess: invalidate,
  });
}

export function useDeleteUser() {
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async (userId: string) => {
      await deleteUser(userId);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateUserBoards() {
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: ({ userId, boardIds }: { userId: string; boardIds: string[] }) =>
      setUserBoards(userId, boardIds),
    onSuccess: invalidate,
  });
}

export const useSetUserBoards = useUpdateUserBoards;
