"use client";

import { Flag, Siren } from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { getAvatarGradient, getInitials, getPriorityLabel } from "@/lib/task-utils";
import { PRIORITIES } from "@/types/task";
import type { Member, Priority, TaskLabel } from "@/types/task";
import { countActiveFilters } from "./filters";
import { EMPTY_BOARD_FILTERS, type BoardFilters, type DueFilter } from "./types";

const DUE_OPTIONS: Array<{ value: DueFilter; label: string }> = [
  { value: "any", label: "Any due date" },
  { value: "overdue", label: "Overdue" },
  { value: "today", label: "Due today" },
  { value: "week", label: "Due this week" },
  { value: "none", label: "No due date" },
];

interface FilterPanelProps {
  filters: BoardFilters;
  onChange: (filters: BoardFilters) => void;
  members: Member[];
  labels: TaskLabel[];
  className?: string;
}

function toggleValue<T>(values: T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function FilterPanel({ filters, onChange, members, labels, className }: FilterPanelProps) {
  const activeCount = countActiveFilters(filters);

  return (
    <div className={cn("flex flex-col gap-3", className)}>
      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Assignee
        </h3>
        <div className="flex flex-wrap gap-1">
          {members.map((member) => {
            const active = filters.assignees.includes(member.id);
            return (
              <button
                key={member.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({ ...filters, assignees: toggleValue(filters.assignees, member.id) })
                }
                className={cn(
                  "inline-flex h-6 items-center gap-1.5 rounded-full border pr-2 pl-1 text-[11px] font-medium transition-colors",
                  active
                    ? "border-foreground/20 bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <Avatar size="sm" className="size-4">
                  <AvatarFallback
                    className={cn(
                      "bg-gradient-to-br text-[8px] font-semibold",
                      getAvatarGradient(member.id),
                    )}
                  >
                    {getInitials(member.name)}
                  </AvatarFallback>
                </Avatar>
                {member.name.split(" ")[0]}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Priority
        </h3>
        <div className="flex flex-wrap gap-1">
          {PRIORITIES.map((priority) => {
            const active = filters.priorities.includes(priority);
            const Icon = priority === "urgent" ? Siren : Flag;
            return (
              <button
                key={priority}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({
                    ...filters,
                    priorities: toggleValue(filters.priorities, priority as Priority),
                  })
                }
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "border-foreground/20 bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <Icon className="size-3" aria-hidden="true" />
                {getPriorityLabel(priority as Priority)}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Label
        </h3>
        <div className="flex flex-wrap gap-1">
          {labels.map((label) => {
            const active = filters.labels.includes(label.id);
            return (
              <button
                key={label.id}
                type="button"
                aria-pressed={active}
                onClick={() =>
                  onChange({ ...filters, labels: toggleValue(filters.labels, label.id) })
                }
                className={cn(
                  "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium transition-colors",
                  active
                    ? "border-foreground/20 bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  aria-hidden="true"
                  className="size-1.5 rounded-full"
                  style={{ backgroundColor: label.color }}
                />
                {label.name}
              </button>
            );
          })}
        </div>
      </section>

      <section className="flex flex-col gap-1.5">
        <h3 className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
          Due date
        </h3>
        <Select
          value={filters.due}
          onValueChange={(value) => onChange({ ...filters, due: value as DueFilter })}
        >
          <SelectTrigger size="sm" className="w-full bg-background" aria-label="Due date filter">
            <SelectValue>
              {(value) =>
                DUE_OPTIONS.find((option) => option.value === value)?.label ?? "Any due date"
              }
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {DUE_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </section>

      <div className="flex items-center justify-between border-t border-border/60 pt-2">
        <span className="text-[11px] text-muted-foreground">
          {activeCount > 0 ? `${activeCount} active` : "No filters"}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={activeCount === 0}
          onClick={() => onChange({ ...EMPTY_BOARD_FILTERS })}
        >
          Clear all
        </Button>
      </div>
    </div>
  );
}
