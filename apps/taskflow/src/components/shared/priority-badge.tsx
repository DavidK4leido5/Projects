import { Flag, Siren } from "lucide-react";
import { cn } from "@/lib/utils";
import { priorityStyles } from "@/lib/tone-styles";
import type { Priority } from "@/types/task";

export function PriorityBadge({
  priority,
  compact = false,
  className,
}: {
  priority: Priority;
  compact?: boolean;
  className?: string;
}) {
  const Icon = priority === "urgent" ? Siren : Flag;
  const style = priorityStyles[priority];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-md text-[11px] font-medium",
        compact ? "h-6 px-1.5" : "h-6 px-2",
        style.soft,
        className,
      )}
      title={`${style.label} priority`}
    >
      <Icon className={cn("size-3", style.text)} aria-hidden="true" />
      {!compact && style.label}
    </span>
  );
}
