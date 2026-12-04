import type { ReactNode } from "react";
import type { Action, PermissionResource } from "@/permissions/policy";
import { usePermissions } from "@/hooks/use-permissions";

interface CanProps {
  action: Action;
  resource?: PermissionResource;
  fallback?: ReactNode;
  children: ReactNode;
}

export function Can({ action, resource, fallback = null, children }: CanProps) {
  const { can } = usePermissions();
  return can(action, resource) ? children : fallback;
}
