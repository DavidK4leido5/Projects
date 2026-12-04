import type { ReactNode } from "react";
import { Navigate, Outlet } from "react-router-dom";
import { usePermissions } from "@/hooks/use-permissions";
import { AccessDenied } from "./access-denied";

interface RequireAdminProps {
  children?: ReactNode;
  redirectTo?: string;
}

export function RequireAdmin({ children, redirectTo = "/boards" }: RequireAdminProps) {
  const { isAdmin } = usePermissions();

  if (!isAdmin) {
    if (redirectTo) return <Navigate to={redirectTo} replace />;
    return (
      <AccessDenied
        title="Admins only"
        description="Only workspace admins can manage users and roles."
      />
    );
  }

  return children ?? <Outlet />;
}
