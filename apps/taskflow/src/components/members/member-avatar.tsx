import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { getAvatarGradient, getInitials } from "@/lib/task-utils";
import { cn } from "@/lib/utils";

interface MemberAvatarProps {
  id: string;
  name: string;
  avatarUrl?: string;
  className?: string;
}

export function MemberAvatar({ id, name, avatarUrl, className }: MemberAvatarProps) {
  return (
    <Avatar className={cn("shrink-0", className)}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt={name} /> : null}
      <AvatarFallback
        className={cn("bg-gradient-to-br text-[10px] font-semibold", getAvatarGradient(id))}
      >
        {getInitials(name)}
      </AvatarFallback>
    </Avatar>
  );
}
