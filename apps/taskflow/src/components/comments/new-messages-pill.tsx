import { ArrowDown, X } from "lucide-react";

interface NewMessagesPillProps {
  count: number;
  onJump: () => void;
  onDismiss: () => void;
}

export function NewMessagesPill({ count, onJump, onDismiss }: NewMessagesPillProps) {
  if (count <= 0) return null;

  return (
    <div className="pointer-events-none absolute inset-x-0 top-2 z-20 flex justify-center">
      <div className="pointer-events-auto flex items-center gap-0.5 rounded-full bg-foreground py-1 pr-1 pl-2.5 text-background shadow-lg">
        <button
          type="button"
          onClick={onJump}
          className="inline-flex items-center gap-1 text-[11px] font-medium"
        >
          <ArrowDown className="size-3" aria-hidden="true" />
          {count} new message{count === 1 ? "" : "s"}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss new message notification"
          className="ml-1 flex size-5 items-center justify-center rounded-full text-background/70 hover:bg-background/15 hover:text-background"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
