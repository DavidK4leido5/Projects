import { useEffect, useMemo } from "react";
import { useRouter } from "@/lib/navigation";
import { useRoutePrefetch } from "@/lib/route-prefetch";
import { useAppStore } from "@/stores/app-store";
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

const navigationCommands = [
  { href: "/boards", label: "Go to boards", icon: LayoutGrid },
  { href: "/my-tasks", label: "Go to My Tasks", icon: ListChecks },
  { href: "/inbox", label: "Go to inbox", icon: Inbox },
  { href: "/profile", label: "Go to profile", icon: UserRound },
] as const;

/**
 * Command palette. Open/query state lives in the app store (memory only) so the
 * sidebar and mobile top bar can open it without a context provider. Highlighted
 * destinations are prefetched on keyboard selection and pointer hover.
 */
export function CommandMenu() {
  const open = useAppStore((state) => state.commandPalette.commandOpen);
  const query = useAppStore((state) => state.commandPalette.commandQuery);
  const setQuery = useAppStore((state) => state.setCommandQuery);
  const openPalette = useAppStore((state) => state.openCommandPalette);
  const closePalette = useAppStore((state) => state.closeCommandPalette);
  const { boards } = useWorkspace();
  const router = useRouter();
  const prefetch = useRoutePrefetch();

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === "k" && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        useAppStore.getState().toggleCommandPalette();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);

  const hrefByValue = useMemo(() => {
    const map = new Map<string, string>();
    for (const command of navigationCommands) map.set(command.label, command.href);
    for (const board of boards) map.set(`${board.name} ${board.kind}`, `/boards/${board.id}`);
    map.set("new board", "/boards?new=1");
    map.set("new task", "/boards");
    return map;
  }, [boards]);

  function runCommand(href: string) {
    closePalette();
    setQuery("");
    router.push(href);
  }

  function handleOpenChange(next: boolean) {
    if (next) {
      openPalette();
      return;
    }
    closePalette();
    setQuery("");
  }

  return (
    <CommandDialog
      open={open}
      onOpenChange={handleOpenChange}
      title="Command menu"
      description="Search boards, jump to a page, or create something new."
    >
      <Command
        onValueChange={(value) => {
          const href = hrefByValue.get(value);
          if (href) prefetch(href);
        }}
      >
        <CommandInput
          placeholder="Search boards and pages…"
          value={query}
          onValueChange={setQuery}
        />
        <CommandList>
          <CommandEmpty>No results found.</CommandEmpty>
          <CommandGroup heading="Navigation">
            {navigationCommands.map(({ href, label, icon: Icon }) => (
              <CommandItem
                key={href}
                value={label}
                onPointerEnter={() => prefetch(href)}
                onSelect={() => runCommand(href)}
              >
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {label}
              </CommandItem>
            ))}
          </CommandGroup>
          <CommandSeparator />
          <CommandGroup heading="Boards">
            {boards.map((board) => {
              const Icon = getBoardIcon(board.icon);
              const href = `/boards/${board.id}`;
              return (
                <CommandItem
                  key={board.id}
                  value={`${board.name} ${board.kind}`}
                  onPointerEnter={() => prefetch(href)}
                  onSelect={() => runCommand(href)}
                >
                  <Icon
                    className={cn(
                      "size-4",
                      tintStyles[board.tint]?.text ?? "text-muted-foreground",
                    )}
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
            <CommandItem
              value="new board"
              onPointerEnter={() => prefetch("/boards?new=1")}
              onSelect={() => runCommand("/boards?new=1")}
            >
              <CirclePlus className="text-muted-foreground" aria-hidden="true" />
              New board
            </CommandItem>
            {/* INTEGRATION: wire the command menu "New task" action to the task composer once it ships. */}
            <CommandItem
              value="new task"
              onPointerEnter={() => prefetch("/boards")}
              onSelect={() => runCommand("/boards")}
            >
              <ListPlus className="text-muted-foreground" aria-hidden="true" />
              New task
            </CommandItem>
          </CommandGroup>
        </CommandList>
      </Command>
    </CommandDialog>
  );
}

export function CommandMenuTrigger() {
  const openPalette = useAppStore((state) => state.openCommandPalette);

  return (
    <button
      type="button"
      onClick={() => openPalette()}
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
