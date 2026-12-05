import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { tintStyles } from "@/lib/tone-styles";
import type { BoardTint } from "@/types/board";

function stylesFor(tint: BoardTint) {
  return tintStyles[tint] ?? tintStyles.violet;
}

interface TintedIconTileProps {
  icon: LucideIcon;
  tint: BoardTint;
  size?: "sm" | "md" | "lg";
  className?: string;
}

export function TintedIconTile({ icon: Icon, tint, size = "md", className }: TintedIconTileProps) {
  return (
    <span
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-lg",
        size === "sm" && "size-7 [&_svg]:size-3.5",
        size === "md" && "size-8 [&_svg]:size-4",
        size === "lg" && "size-10 [&_svg]:size-5",
        stylesFor(tint).tile,
        className,
      )}
      aria-hidden="true"
    >
      <Icon />
    </span>
  );
}
