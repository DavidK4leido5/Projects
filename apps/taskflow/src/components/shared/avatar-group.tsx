import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { getAvatarGradient, getInitials } from "@/lib/task-utils";
import type { Member } from "@/types/task";

interface AvatarGroupProps {
  members: Member[];
  max?: number;
  size?: "sm" | "md";
  className?: string;
}

export function AvatarGroup({ members, max = 3, size = "sm", className }: AvatarGroupProps) {
  const visible = members.slice(0, max);
  const overflow = members.length - visible.length;
  return (
    <div
      className={cn("flex -space-x-1.5", className)}
      aria-label={members.map((member) => member.name).join(", ")}
    >
      {visible.map((member) => (
        <Avatar
          key={member.id}
          size={size === "sm" ? "sm" : "default"}
          className="ring-2 ring-background"
        >
          {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt={member.name} /> : null}
          <AvatarFallback
            className={cn(
              "bg-gradient-to-br text-[10px] font-semibold",
              getAvatarGradient(member.id),
            )}
          >
            {getInitials(member.name)}
          </AvatarFallback>
        </Avatar>
      ))}
      {overflow > 0 ? (
        <span className="relative flex size-6 items-center justify-center rounded-full bg-muted text-[10px] font-medium text-muted-foreground ring-2 ring-background">
          +{overflow}
        </span>
      ) : null}
    </div>
  );
}
