import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { setAuthSession } from "@/lib/api";
import { useSession } from "@/lib/auth-store";
import { workspaceKey } from "@/hooks/use-workspace";
import {
  createUser,
  deleteUser,
  fetchUsers,
  setUserBoards,
  updateUser,
  type CreateUserInput,
  type UpdateUserInput,
  type UserQuery,
} from "@/lib/collab-api";

export const usersKey = ["users"] as const;

function useRequiredSession() {
  const session = useSession();
  if (!session) throw new Error("Your session has expired. Sign in again.");
  return session;
}

function useUserInvalidator() {
  const client = useQueryClient();
  return () => {
    void client.invalidateQueries({ queryKey: usersKey });
    void client.invalidateQueries({ queryKey: ["workspace-members"] });
    void client.invalidateQueries({ queryKey: workspaceKey });
  };
}

export function useUsers(query: UserQuery) {
  const session = useRequiredSession();
  return useQuery({
    queryKey: [...usersKey, query] as const,
    queryFn: async () => {
      setAuthSession(session);
      return fetchUsers(query);
    },
    placeholderData: keepPreviousData,
    staleTime: 30_000,
    throwOnError: false,
  });
}

export function useCreateUser() {
  const session = useRequiredSession();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async (input: CreateUserInput) => {
      setAuthSession(session);
      return createUser(input);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateUser() {
  const session = useRequiredSession();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async ({ userId, input }: { userId: string; input: UpdateUserInput }) => {
      setAuthSession(session);
      return updateUser(userId, input);
    },
    onSuccess: invalidate,
  });
}

export function useDeleteUser() {
  const session = useRequiredSession();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async (userId: string) => {
      setAuthSession(session);
      await deleteUser(userId);
    },
    onSuccess: invalidate,
  });
}

export function useUpdateUserBoards() {
  const session = useRequiredSession();
  const invalidate = useUserInvalidator();
  return useMutation({
    mutationFn: async ({ userId, boardIds }: { userId: string; boardIds: string[] }) => {
      setAuthSession(session);
      return setUserBoards(userId, boardIds);
    },
    onSuccess: invalidate,
  });
}

export const useSetUserBoards = useUpdateUserBoards;
