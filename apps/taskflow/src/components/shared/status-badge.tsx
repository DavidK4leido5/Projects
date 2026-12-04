import { cn } from "@/lib/utils";
import { statusStyles } from "@/lib/tone-styles";
import type { TaskStatus } from "@/types/task";
import { StatusIcon } from "./status-icon";

export function StatusBadge({ status, className }: { status: TaskStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-[11px] font-medium",
        statusStyles[status].soft,
        className,
      )}
    >
      <StatusIcon status={status} className="size-3" />
      {statusStyles[status].label}
    </span>
  );
}
