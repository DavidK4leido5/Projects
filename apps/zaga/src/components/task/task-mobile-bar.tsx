"use client";

import { Send } from "lucide-react";
import { useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

interface TaskMobileBarProps {
  onAdd: (labels: string[]) => void;
}

/**
 * Mobile contextual action bar: fixed to the bottom edge, safe-area padded,
 * keyboard friendly (16px input prevents iOS zoom, Enter submits, focus kept
 * after adding).
 *
 * INTEGRATION: the (app) shell hides its fixed mobile bottom nav on
 * /boards/[boardId]/tasks/[taskId] because this page owns the mobile bottom
 * edge. Two stacked fixed bars would cover the checklist and both would claim
 * the safe-area inset. The page reserves its own bottom padding (pb-28) for
 * this bar.
 */
export function TaskMobileBar({ onAdd }: TaskMobileBarProps) {
  const [draft, setDraft] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const label = draft.trim();
    if (!label) return;
    onAdd([label]);
    setDraft("");
    inputRef.current?.focus();
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      setDraft("");
      inputRef.current?.blur();
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-background/95 px-3 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur lg:hidden">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <label htmlFor="mobile-checklist-add" className="sr-only">
          Add a checklist step
        </label>
        <Input
          id="mobile-checklist-add"
          ref={inputRef}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Add a step…"
          enterKeyHint="send"
          className="h-10 flex-1 rounded-lg bg-muted/40 text-[13px]"
        />
        <Button
          type="submit"
          size="icon"
          className="size-10 shrink-0 rounded-lg"
          aria-label="Add step"
          disabled={draft.trim().length === 0}
        >
          <Send className="size-4" aria-hidden="true" />
        </Button>
      </form>
    </div>
  );
}
