import { Search, X } from "lucide-react";
import { useRef } from "react";
import { Input } from "@/components/ui/input";

interface CommentSearchProps {
  value: string;
  onChange: (value: string) => void;
  onClose: () => void;
}

export function CommentSearch({ value, onChange, onClose }: CommentSearchProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className="relative shrink-0 px-3 pb-2">
      <Search
        className="pointer-events-none absolute top-2 left-5.5 size-3.5 text-muted-foreground"
        aria-hidden="true"
      />
      <Input
        ref={inputRef}
        autoFocus
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
        }}
        placeholder="Search comments and activity…"
        aria-label="Search comments and activity"
        className="h-8 bg-background pl-7 pr-8 text-[12px]"
      />
      {value ? (
        <button
          type="button"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          aria-label="Clear search"
          className="absolute top-1.5 right-5 flex size-5 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
        >
          <X className="size-3" aria-hidden="true" />
        </button>
      ) : null}
    </div>
  );
}
