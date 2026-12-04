import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarGradient, getInitials } from "@/lib/collab-utils";
import type { Member } from "@/types/task";
import { cn } from "@/lib/utils";

interface UserAvatarProps {
  member?: Pick<Member, "id" | "name" | "avatarUrl"> | null;
  size?: "sm" | "default";
  className?: string;
}

export function UserAvatar({ member, size = "default", className }: UserAvatarProps) {
  const name = member?.name?.trim() || "Deleted user";
  const id = member?.id ?? name;

  return (
    <Avatar size={size} className={cn("shrink-0", className)} aria-hidden="true">
      {member?.avatarUrl ? <AvatarImage src={member.avatarUrl} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "bg-gradient-to-br text-[10px] font-semibold text-foreground",
          getAvatarGradient(id),
        )}
      >
        {getInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
