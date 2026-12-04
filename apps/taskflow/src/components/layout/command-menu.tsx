import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "@/lib/navigation";
import {
  CirclePlus,
  Inbox,
  LayoutGrid,
  ListChecks,
  ListPlus,
  Search,
  UserRound,
} from "lucide-react";
import {
  Command,
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { getBoardIcon } from "@/lib/icon-map";
import { useWorkspace } from "@/hooks/use-workspace";
import { tintStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";

interface CommandMenuContextValue {
  open: boolean;
  setOpen: (open: boolean) => void;
}

const CommandMenuContext = createContext<CommandMenuContextValue | null>(null);

export function useCommandMenu(): CommandMenuContextValue {
  const context = useContext(CommandMenuContext);
  if (!context) {
    throw new Error("useCommandMenu must be used within CommandMenuProvider");
  }
  return context;
}

const navigationCommands = [
  { href: "/boards", label: "Go to boards", icon: LayoutGrid },
  { href: "/my-tasks", label: "Go to My Tasks", icon: ListChecks },
  { href: "/inbox", label: "Go to inbox", icon: Inbox },
  { href: "/profile", label: "Go to profile", icon: UserRound },
];

export function CommandMenuProvider({ children }: { children: ReactNode }) {
  const { boards } = useWorkspace();
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        setOpen((current) => !current);
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const contextValue = useMemo(() => ({ open, setOpen }), [open]);

  function runCommand(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <CommandMenuContext.Provider value={contextValue}>
      {children}
      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Command menu"
        description="Search boards, jump to a page, or create something new."
      >
        <Command>
          <CommandInput placeholder="Search boards and pages…" />
          <CommandList>
            <CommandEmpty>No results found.</CommandEmpty>
            <CommandGroup heading="Navigation">
              {navigationCommands.map(({ href, label, icon: Icon }) => (
                <CommandItem key={href} value={label} onSelect={() => runCommand(href)}>
                  <Icon className="text-muted-foreground" aria-hidden="true" />
                  {label}
                </CommandItem>
              ))}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Boards">
              {boards.map((board) => {
                const Icon = getBoardIcon(board.icon);
                return (
                  <CommandItem
                    key={board.id}
                    value={`${board.name} ${board.kind}`}
                    onSelect={() => runCommand(`/boards/${board.id}`)}
                  >
                    <Icon
                      className={cn("size-4", tintStyles[board.tint].text)}
                      aria-hidden="true"
                    />
                    <span className="truncate">{board.name}</span>
                    <span className="ml-auto text-[10px] capitalize text-muted-foreground">
                      {board.kind}
                    </span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading="Actions">
              <CommandItem value="new board" onSelect={() => runCommand("/boards?new=1")}>
                <CirclePlus className="text-muted-foreground" aria-hidden="true" />
                New board
              </CommandItem>
              {/* INTEGRATION: wire the command menu "New task" action to the task composer once it ships. */}
              <CommandItem value="new task" onSelect={() => runCommand("/boards")}>
                <ListPlus className="text-muted-foreground" aria-hidden="true" />
                New task
              </CommandItem>
            </CommandGroup>
          </CommandList>
        </Command>
      </CommandDialog>
    </CommandMenuContext.Provider>
  );
}

export function CommandMenuTrigger() {
  const { setOpen } = useCommandMenu();

  return (
    <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label="Search boards and pages"
      className="flex h-8 items-center gap-2 rounded-lg border border-border/80 bg-background px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <Search className="size-3.5" aria-hidden="true" />
      <span>Search</span>
      <kbd className="ml-5 rounded border border-border/70 bg-muted/60 px-1 py-0.5 font-sans text-[10px] leading-none text-muted-foreground">
        ⌘K
      </kbd>
    </button>
  );
}
