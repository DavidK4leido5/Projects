import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

interface DateSeparatorProps {
  label: string;
  dateKey: string;
  collapsed: boolean;
  hiddenCount: number;
  onToggle: (dateKey: string) => void;
}

export function DateSeparator({
  label,
  dateKey,
  collapsed,
  hiddenCount,
  onToggle,
}: DateSeparatorProps) {
  return (
    <div className="relative flex items-center justify-center py-2">
      <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-border/60" />
      <button
        type="button"
        onClick={() => onToggle(dateKey)}
        aria-expanded={!collapsed}
        className="relative z-10 inline-flex items-center gap-1 rounded-full border border-border/60 bg-background px-2.5 py-0.5 text-[10px] font-medium text-muted-foreground shadow-xs transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
      >
        {label}
        <ChevronDown
          className={cn("size-3 transition-transform", collapsed ? "-rotate-90" : "rotate-0")}
          aria-hidden="true"
        />
        {collapsed && hiddenCount > 0 ? (
          <span className="text-[9px] tabular-nums">({hiddenCount} hidden)</span>
        ) : null}
      </button>
    </div>
  );
}
