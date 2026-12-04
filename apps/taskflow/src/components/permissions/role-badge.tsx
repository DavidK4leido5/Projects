import { cn } from "@/lib/utils";
import type { Role } from "@/permissions/policy";

const ROLE_STYLES: Record<Role, { label: string; className: string }> = {
  ADMIN: {
    label: "Admin",
    className:
      "border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-400/20 dark:bg-violet-400/10 dark:text-violet-300",
  },
  PROJECT_MANAGER: {
    label: "Project manager",
    className:
      "border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-400/20 dark:bg-blue-400/10 dark:text-blue-300",
  },
  USER: {
    label: "User",
    className:
      "border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-400/20 dark:bg-slate-400/10 dark:text-slate-300",
  },
};

interface RoleBadgeProps {
  role: Role;
  className?: string;
  short?: boolean;
}

export function RoleBadge({ role, className, short = false }: RoleBadgeProps) {
  const style = ROLE_STYLES[role];
  const label = short
    ? role === "PROJECT_MANAGER"
      ? "PM"
      : role === "ADMIN"
        ? "Admin"
        : "User"
    : style.label;
  return (
    <span
      className={cn(
        "inline-flex h-5 items-center rounded-md border px-1.5 text-[10px] font-medium whitespace-nowrap",
        style.className,
        className,
      )}
    >
      {label}
    </span>
  );
}

export function getRoleLabel(role: Role): string {
  return ROLE_STYLES[role].label;
}
