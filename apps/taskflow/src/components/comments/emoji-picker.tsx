import { Smile } from "lucide-react";
import { useState } from "react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

const EMOJIS = [
  "😀",
  "😄",
  "😁",
  "😊",
  "🙂",
  "😉",
  "😍",
  "😘",
  "😎",
  "🤔",
  "🤨",
  "😐",
  "😑",
  "😴",
  "😮",
  "😲",
  "😢",
  "😭",
  "😤",
  "😡",
  "🤯",
  "🥳",
  "🤝",
  "👏",
  "👍",
  "👎",
  "👌",
  "✌️",
  "🙌",
  "🙏",
  "💪",
  "🫡",
  "🔥",
  "✨",
  "🎉",
  "💡",
  "✅",
  "❌",
  "⚠️",
  "❤️",
];

interface EmojiPickerProps {
  onSelect: (emoji: string) => void;
  disabled?: boolean;
}

export function EmojiPicker({ onSelect, disabled }: EmojiPickerProps) {
  const [open, setOpen] = useState(false);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        type="button"
        disabled={disabled}
        aria-label="Insert emoji"
        title="Emoji"
        className={cn(
          "inline-flex size-6 items-center justify-center rounded-md text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50",
        )}
      >
        <Smile className="size-3.5" aria-hidden="true" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-1.5">
        <div className="grid max-h-52 grid-cols-8 gap-0.5 overflow-y-auto">
          {EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              aria-label={"Insert " + emoji}
              className="flex size-7 items-center justify-center rounded-md text-base transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
              onClick={() => {
                onSelect(emoji);
                setOpen(false);
              }}
            >
              {emoji}
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}
