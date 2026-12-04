import { cn } from "@/lib/utils";
import { statusStyles } from "@/lib/tone-styles";
import type { TaskStatus } from "@/types/task";

export function SegmentedBar({
  counts,
  className,
}: {
  counts: Record<TaskStatus, number>;
  className?: string;
}) {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  return (
    <div
      className={cn("flex h-1.5 w-full overflow-hidden rounded-full bg-muted", className)}
      aria-hidden="true"
    >
      {total === 0
        ? null
        : (Object.keys(counts) as TaskStatus[]).map((status) =>
            counts[status] > 0 ? (
              <span
                key={status}
                className={cn("h-full", statusStyles[status].dot)}
                style={{ width: `${(counts[status] / total) * 100}%` }}
              />
            ) : null,
          )}
    </div>
  );
}
