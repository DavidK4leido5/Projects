import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { Role } from "@/permissions/policy";

const LABELS: Record<Role, string> = {
  ADMIN: "Admin",
  PROJECT_MANAGER: "Project manager",
  USER: "User",
};

const STYLES: Record<Role, string> = {
  ADMIN: "border-transparent bg-foreground text-background",
  PROJECT_MANAGER: "border-transparent bg-blue-500/10 text-blue-700 dark:text-blue-300",
  USER: "border-border bg-background text-muted-foreground",
};

export function MemberRoleBadge({ role, className }: { role: Role; className?: string }) {
  return (
    <Badge
      variant="outline"
      className={cn("h-5 px-1.5 text-[10px] font-medium", STYLES[role], className)}
    >
      {LABELS[role]}
    </Badge>
  );
}
