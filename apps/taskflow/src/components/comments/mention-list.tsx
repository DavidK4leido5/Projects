import { forwardRef, useEffect, useImperativeHandle, useState } from "react";
import { UserAvatar } from "./user-avatar";
import { cn } from "@/lib/utils";
import type { Member } from "@/types/task";

export interface MentionListHandle {
  onKeyDown: (props: { event: KeyboardEvent }) => boolean;
}

interface MentionListProps {
  items: Member[];
  command: (member: Member) => void;
}

export const MentionList = forwardRef<MentionListHandle, MentionListProps>(function MentionList(
  { items, command },
  ref,
) {
  const [selected, setSelected] = useState(0);

  useEffect(() => {
    setSelected(0);
  }, [items]);

  function select(index: number) {
    const member = items[index];
    if (member) command(member);
  }

  useImperativeHandle(ref, () => ({
    onKeyDown: ({ event }) => {
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setSelected((value) => (value + items.length - 1) % Math.max(items.length, 1));
        return true;
      }
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setSelected((value) => (value + 1) % Math.max(items.length, 1));
        return true;
      }
      if (event.key === "Enter" || event.key === "Tab") {
        event.preventDefault();
        select(selected);
        return true;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        return true;
      }
      return false;
    },
  }));

  if (items.length === 0) {
    return (
      <div className="w-60 rounded-lg border border-border bg-popover p-2 text-[11px] text-muted-foreground shadow-md">
        No members found.
      </div>
    );
  }

  return (
    <div
      role="listbox"
      aria-label="Mention a member"
      className="z-50 max-h-56 w-64 overflow-y-auto rounded-lg border border-border bg-popover p-1 shadow-md"
    >
      {items.map((member, index) => (
        <button
          key={member.id}
          type="button"
          role="option"
          aria-selected={index === selected}
          onMouseDown={(event) => {
            event.preventDefault();
            select(index);
          }}
          onMouseEnter={() => setSelected(index)}
          className={cn(
            "flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left transition-colors",
            index === selected ? "bg-accent text-accent-foreground" : "hover:bg-muted",
          )}
        >
          <UserAvatar member={member} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12px] font-medium">{member.name}</span>
            {member.email ? (
              <span className="block truncate text-[10px] text-muted-foreground">
                {member.email}
              </span>
            ) : null}
          </span>
        </button>
      ))}
    </div>
  );
});
