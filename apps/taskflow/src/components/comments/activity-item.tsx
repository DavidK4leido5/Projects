import { formatCommentTime } from "@/lib/collab-utils";
import type { TaskActivity } from "@/types/collab";

export function ActivityItem({ activity }: { activity: TaskActivity }) {
  return (
    <div className="flex items-start gap-2 py-0.5 text-[11px] leading-relaxed text-muted-foreground">
      <span
        aria-hidden="true"
        className="mt-1.5 size-1.5 shrink-0 rounded-full bg-muted-foreground/35"
      />
      <span className="min-w-0 flex-1">
        <span className="font-medium text-foreground/75">{activity.actorName}</span> {activity.text}
      </span>
      <time
        dateTime={activity.createdAt}
        className="ml-auto shrink-0 pl-2 text-[10px] tabular-nums text-muted-foreground/70"
      >
        {formatCommentTime(activity.createdAt)}
      </time>
    </div>
  );
}
