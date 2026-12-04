import { zodResolver } from "@hookform/resolvers/zod";
import { LayoutGrid, Loader2 } from "lucide-react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { ResponsiveModal } from "@/components/shared/responsive-modal";
import { Button } from "@/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { EMPTY_STATUS_COUNTS } from "@/lib/board-utils";
import { boardIconMap } from "@/lib/icon-map";
import { tintStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";
import { BOARD_TINTS, type Board, type BoardTint } from "@/types/board";
import type { Member } from "@/types/task";
import { BoardCard } from "./board-card";
import { BOARD_KIND_LABEL, BOARD_KIND_OPTIONS } from "./board-display";

const newBoardSchema = z.object({
  name: z.string().trim().min(1, "Give the board a name").max(48, "Keep the name to 48 characters"),
  description: z.string().trim().max(160, "Keep the description to 160 characters"),
  kind: z.enum(["personal", "team", "project"]),
  icon: z.string().min(1),
  tint: z.enum(["violet", "pink", "blue", "green", "amber", "rose", "slate"]),
});

type NewBoardFormValues = z.infer<typeof newBoardSchema>;

export interface NewBoardInput {
  name: string;
  description: string;
  kind: Board["kind"];
  icon: string;
  tint: BoardTint;
}

const DEFAULT_VALUES: NewBoardFormValues = {
  name: "",
  description: "",
  kind: "team",
  icon: "LayoutGrid",
  tint: "violet",
};

const TINT_LABEL: Record<BoardTint, string> = {
  violet: "Violet",
  pink: "Pink",
  blue: "Blue",
  green: "Green",
  amber: "Amber",
  rose: "Rose",
  slate: "Slate",
};

const ICON_OPTIONS = Object.keys(boardIconMap);

interface NewBoardFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  currentUser: Member;
  pending?: boolean;
  onCreateBoard: (input: NewBoardInput) => Promise<void> | void;
}

export function NewBoardForm({
  open,
  onOpenChange,
  currentUser,
  pending = false,
  onCreateBoard,
}: NewBoardFormProps) {
  const form = useForm<NewBoardFormValues>({
    resolver: zodResolver(newBoardSchema),
    defaultValues: DEFAULT_VALUES,
    mode: "onSubmit",
    reValidateMode: "onChange",
  });

  const values = useWatch({ control: form.control });

  const draftName = values.name?.trim() || "Untitled board";
  const draftDescription =
    values.description?.trim() ||
    "Add a short description so the team knows what this board is for.";
  const draftKind = values.kind ?? DEFAULT_VALUES.kind;
  const draftIcon = values.icon ?? DEFAULT_VALUES.icon;
  const draftTint = values.tint ?? DEFAULT_VALUES.tint;

  const previewBoard: Board = {
    id: "new-board-preview",
    name: draftName,
    description: draftDescription,
    kind: draftKind,
    icon: draftIcon,
    tint: draftTint,
    pinned: false,
    archived: false,
    members: [currentUser],
    updatedAt: new Date().toISOString(),
    createdBy: currentUser.id,
    taskCounts: { ...EMPTY_STATUS_COUNTS },
    progress: 0,
  };

  function handleOpenChange(next: boolean) {
    if (!next) form.reset(DEFAULT_VALUES);
    onOpenChange(next);
  }

  async function handleSubmit(input: NewBoardFormValues) {
    try {
      await onCreateBoard({
        name: input.name,
        description: input.description,
        kind: input.kind,
        icon: input.icon,
        tint: input.tint,
      });
      form.reset(DEFAULT_VALUES);
      onOpenChange(false);
    } catch {
      // The page owns the error toast; keep the form open so the user can retry.
    }
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={handleOpenChange}
      title="New board"
      description="Create a focused space for a project, a team, or a personal list."
      className="max-md:pb-[calc(4.5rem+env(safe-area-inset-bottom))]"
      footer={
        <div className="flex items-center justify-end gap-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={pending}
            className="max-sm:h-11"
            onClick={() => handleOpenChange(false)}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            form="new-board-form"
            size="sm"
            disabled={pending}
            className="gap-1.5 bg-foreground px-3 text-background hover:bg-foreground/90 max-sm:h-11 max-sm:px-4"
          >
            {pending ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : null}
            {pending ? "Creating…" : "Create board"}
          </Button>
        </div>
      }
    >
      <div className="rounded-xl border border-border/70 bg-muted/30 p-3">
        <div className="mb-2 flex items-center justify-between gap-2 px-0.5">
          <span className="text-[10px] font-semibold tracking-[0.14em] text-muted-foreground uppercase">
            Live preview
          </span>
          <span className="text-[10px] text-muted-foreground">
            {BOARD_KIND_LABEL[draftKind]} · {TINT_LABEL[draftTint]}
          </span>
        </div>
        <div className="mx-auto w-full max-w-[340px]">
          <BoardCard board={previewBoard} interactive={false} />
        </div>
      </div>

      <Form {...form}>
        <form
          id="new-board-form"
          onSubmit={form.handleSubmit(handleSubmit)}
          className="mt-5 space-y-4"
        >
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Board name</FormLabel>
                <FormControl>
                  <Input
                    {...field}
                    placeholder="e.g. Product Launch"
                    autoComplete="off"
                    className="h-9 text-[13px]"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="description"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Description</FormLabel>
                <FormControl>
                  <Textarea
                    {...field}
                    rows={2}
                    placeholder="What is this board for?"
                    className="min-h-[64px] resize-none text-[13px]"
                  />
                </FormControl>
                <FormDescription>Optional. Shown on the board card.</FormDescription>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="kind"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Board type</FormLabel>
                <ToggleGroup
                  value={[field.value]}
                  onValueChange={(next) => {
                    const value = next[0];
                    if (value) field.onChange(value);
                  }}
                  spacing={0}
                  aria-label="Board type"
                  className="flex w-full items-stretch gap-0 rounded-lg border border-input bg-muted/40 p-0.5"
                >
                  {BOARD_KIND_OPTIONS.map((option) => {
                    const selected = field.value === option.value;
                    return (
                      <ToggleGroupItem
                        key={option.value}
                        value={option.value}
                        className={cn(
                          "min-h-11 flex-1 flex-col gap-0.5 rounded-md px-2 py-1.5 hover:bg-transparent aria-pressed:bg-foreground aria-pressed:text-background aria-pressed:hover:bg-foreground/90",
                          selected ? "text-background" : "text-muted-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "text-xs font-medium",
                            selected ? "text-background" : "text-muted-foreground",
                          )}
                        >
                          {option.label}
                        </span>
                        <span
                          className={cn(
                            "text-[10px] font-normal",
                            selected ? "text-background/70" : "text-muted-foreground",
                          )}
                        >
                          {option.hint}
                        </span>
                      </ToggleGroupItem>
                    );
                  })}
                </ToggleGroup>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="icon"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Icon</FormLabel>
                <div
                  role="radiogroup"
                  aria-label="Board icon"
                  className="grid grid-cols-6 gap-1.5 pt-0.5 sm:grid-cols-8"
                >
                  {ICON_OPTIONS.map((iconName) => {
                    const Icon = boardIconMap[iconName] ?? LayoutGrid;
                    const selected = field.value === iconName;
                    return (
                      <button
                        key={iconName}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={iconName}
                        title={iconName}
                        onClick={() => field.onChange(iconName)}
                        className={cn(
                          "flex h-10 items-center justify-center rounded-lg border border-transparent bg-muted/50 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          selected &&
                            "border-foreground/20 bg-foreground text-background hover:bg-foreground hover:text-background",
                        )}
                      >
                        <Icon className="size-4" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="tint"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-xs">Tint</FormLabel>
                <div
                  role="radiogroup"
                  aria-label="Board tint"
                  className="flex flex-wrap items-center gap-1.5 pt-0.5"
                >
                  {BOARD_TINTS.map((tint) => {
                    const selected = field.value === tint;
                    return (
                      <button
                        key={tint}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        aria-label={TINT_LABEL[tint]}
                        title={TINT_LABEL[tint]}
                        onClick={() => field.onChange(tint)}
                        className={cn(
                          "grid size-10 place-items-center rounded-full border transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                          selected
                            ? "border-foreground/30 ring-2 ring-foreground/10"
                            : "border-transparent hover:border-border",
                        )}
                      >
                        <span
                          className={cn("size-5 rounded-full", tintStyles[tint].solid)}
                          aria-hidden="true"
                        />
                      </button>
                    );
                  })}
                  <span className="ml-1.5 text-[11px] text-muted-foreground">
                    {TINT_LABEL[field.value]}
                  </span>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
    </ResponsiveModal>
  );
}
