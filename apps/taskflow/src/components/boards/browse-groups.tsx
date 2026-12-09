import { Archive, FolderKanban, Pin, User, Users, type LucideIcon } from "lucide-react";
import { TintedIconTile } from "@/components/shared/tinted-icon-tile";
import { cn } from "@/lib/utils";
import type { BoardTint } from "@/types/board";
import type { BoardFilter } from "./board-display";

const GROUP_TILES: { value: BoardFilter; label: string; icon: LucideIcon; tint: BoardTint }[] = [
  { value: "pinned", label: "Pinned", icon: Pin, tint: "amber" },
  { value: "personal", label: "Personal", icon: User, tint: "pink" },
  { value: "team", label: "Team", icon: Users, tint: "blue" },
  { value: "projects", label: "Projects", icon: FolderKanban, tint: "violet" },
  { value: "archived", label: "Archived", icon: Archive, tint: "slate" },
];

interface BoardsBrowseGroupsProps {
  filter: BoardFilter;
  counts: Record<BoardFilter, number>;
  onFilterChange: (filter: BoardFilter) => void;
}

export function BoardsBrowseGroups({ filter, counts, onFilterChange }: BoardsBrowseGroupsProps) {
  return (
    <section
      aria-labelledby="browse-groups-heading"
      className="rounded-xl border border-border/80 bg-card p-4"
    >
      <div className="relative">
        <div className="min-w-0 pr-12">
          <h2
            id="browse-groups-heading"
            className="text-[13px] font-semibold tracking-tight text-foreground"
          >
            Browse by group
          </h2>
          <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
            Filter the library by scope, pinning, or archive state.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onFilterChange("all")}
          aria-hidden={filter === "all"}
          tabIndex={filter === "all" ? -1 : undefined}
          className={`absolute top-0 right-0 shrink-0 text-[11px] font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline ${
            filter === "all" ? "invisible" : ""
          }`}
        >
          Reset
        </button>
      </div>

      <div className="-mx-1 mt-3 flex snap-x snap-mandatory scroll-px-1 gap-2 overflow-x-auto overscroll-x-contain px-1 pb-1 after:w-1 after:shrink-0 after:content-[''] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {GROUP_TILES.map((tile) => {
          const active = filter === tile.value;
          const count = counts[tile.value];
          return (
            <button
              key={tile.value}
              type="button"
              onClick={() => onFilterChange(tile.value)}
              aria-pressed={active}
              className={cn(
                "flex min-w-[148px] shrink-0 snap-start items-center gap-2.5 rounded-lg border px-2.5 py-2.5 text-left transition-colors sm:min-w-0 sm:flex-1",
                active
                  ? "border-foreground/20 bg-muted/60"
                  : "border-border/70 bg-background hover:border-border hover:bg-muted/40",
              )}
            >
              <TintedIconTile icon={tile.icon} tint={tile.tint} size="sm" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[12px] font-medium text-foreground">
                  {tile.label}
                </span>
                <span className="block text-[11px] tabular-nums text-muted-foreground">
                  {count} {count === 1 ? "board" : "boards"}
                </span>
              </span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
