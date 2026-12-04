import { CheckCircle2, Circle, CircleDashed, CircleDot, Clock3 } from "lucide-react";
import { cn } from "@/lib/utils";
import { statusStyles } from "@/lib/tone-styles";
import type { TaskStatus } from "@/types/task";

const icons = {
  backlog: CircleDashed,
  todo: Circle,
  in_progress: Clock3,
  in_review: CircleDot,
  done: CheckCircle2,
} satisfies Record<TaskStatus, typeof Circle>;

interface StatusIconProps {
  status: TaskStatus;
  className?: string;
  size?: number;
}

export function StatusIcon({ status, className, size }: StatusIconProps) {
  const Icon = icons[status];
  return (
    <Icon size={size} aria-hidden="true" className={cn(statusStyles[status].text, className)} />
  );
}
