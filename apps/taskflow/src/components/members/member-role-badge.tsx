import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BoardRole, WorkspaceRole } from "@/types/collab";

type Role = BoardRole | WorkspaceRole;

interface MemberRoleBadgeProps {
  role: Role;
  global?: boolean;
  className?: string;
}

const LABELS: Record<Role, string> = {
  admin: "Admin",
  member: "Member",
  viewer: "Viewer",
};

export function MemberRoleBadge({ role, global = false, className }: MemberRoleBadgeProps) {
  const label = global ? (role === "admin" ? "Workspace admin" : "Workspace member") : LABELS[role];

  return (
    <Badge
      variant={role === "admin" ? "default" : "outline"}
      className={cn(
        "h-5 px-1.5 text-[10px] font-medium",
        role === "admin" ? "bg-foreground text-background" : "bg-background text-muted-foreground",
        role === "viewer" && "bg-muted/40",
        className,
      )}
    >
      {label}
    </Badge>
  );
}
