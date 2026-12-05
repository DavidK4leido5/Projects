import { CalendarDays, Check, Flag, Siren, UserMinus, UserPlus, X } from "lucide-react";
import { Link } from "@/components/shared/app-link";
import { useId, useState, type ReactNode } from "react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { AvatarGroup } from "@/components/shared/avatar-group";
import { PriorityBadge } from "@/components/shared/priority-badge";
import { formatFullDate, getAvatarGradient, getInitials } from "@/lib/task-utils";
import { priorityStyles, tintStyles } from "@/lib/tone-styles";
import { cn } from "@/lib/utils";
import { PRIORITIES, type Member, type Priority, type Task, type TaskLabel } from "@/types/task";
import type { Board } from "@/types/board";

interface TaskMetadataProps {
  task: Task;
  board: Board;
  labels: TaskLabel[];
  members: Member[];
  currentUser: Member;
  canAssignOthers: boolean;
  canEditDeveloperFields: boolean;
  developerFieldsDisabledReason?: string;
  variant: "sidebar" | "accordion";
  onToggleAssignee: (member: Member) => void;
  onPriorityChange: (priority: Priority) => void;
  onDueDateChange: (value?: string) => void;
  onToggleLabel: (label: TaskLabel) => void;
  onPullRequestUrlChange: (value: string) => void;
}

const INVALID_PULL_REQUEST_URL = "Enter a full URL starting with http:// or https://.";

function pullRequestUrlError(value: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? null : INVALID_PULL_REQUEST_URL;
  } catch {
    return INVALID_PULL_REQUEST_URL;
  }
}

function MetadataRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[64px_minmax(0,1fr)] items-start gap-2">
      <dt className="pt-1 text-[11px] text-muted-foreground">{label}</dt>
      <dd className="min-w-0">{children}</dd>
    </div>
  );
}

function AssigneeSummary({ task }: { task: Task }) {
  if (task.assignees.length === 0) {
    return (
      <span className="inline-flex items-center gap-1.5 text-[12px] text-muted-foreground">
        <UserPlus className="size-3.5" aria-hidden="true" />
        Assign
      </span>
    );
  }

  return (
    <span className="flex min-w-0 items-center gap-2">
      <AvatarGroup members={task.assignees} max={3} />
      <span className="truncate text-[12px] text-muted-foreground">
        {task.assignees.length === 1
          ? task.assignees[0]?.name
          : `${task.assignees.length} assigned`}
      </span>
    </span>
  );
}

function AssigneesField({
  task,
  members,
  currentUser,
  canAssignOthers,
  onToggleAssignee,
}: Pick<
  TaskMetadataProps,
  "task" | "members" | "currentUser" | "canAssignOthers" | "onToggleAssignee"
>) {
  if (!canAssignOthers) {
    const assigned = task.assignees.some((assignee) => assignee.id === currentUser.id);
    return (
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 gap-1.5 px-2 text-[11px] font-medium"
        onClick={() => onToggleAssignee(currentUser)}
        aria-label={assigned ? "Unassign me from this task" : "Assign this task to me"}
      >
        {assigned ? (
          <UserMinus className="size-3.5" aria-hidden="true" />
        ) : (
          <UserPlus className="size-3.5" aria-hidden="true" />
        )}
        {assigned ? "Unassign me" : "Assign to me"}
      </Button>
    );
  }

  return (
    <Popover>
      <PopoverTrigger
        className="flex h-7 max-w-full items-center rounded-md px-1 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label="Edit assignees"
      >
        <AssigneeSummary task={task} />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 p-1.5">
        <Command className="rounded-lg bg-transparent">
          <p className="px-1.5 pt-1 pb-1 text-[11px] font-medium text-muted-foreground">
            Assignees
          </p>
          <CommandInput placeholder="Search people…" aria-label="Search people" />
          <CommandList>
            <CommandEmpty>No people found.</CommandEmpty>
            <CommandGroup>
              {members.map((member) => {
                const assigned = task.assignees.some((assignee) => assignee.id === member.id);
                return (
                  <CommandItem
                    key={member.id}
                    value={member.name}
                    onSelect={() => onToggleAssignee(member)}
                  >
                    <Avatar size="sm" aria-hidden="true">
                      {member.avatarUrl ? <AvatarImage src={member.avatarUrl} alt="" /> : null}
                      <AvatarFallback
                        className={cn(
                          "bg-gradient-to-br text-[9px] font-semibold",
                          getAvatarGradient(member.id),
                        )}
                      >
                        {getInitials(member.name)}
                      </AvatarFallback>
                    </Avatar>
                    <span className="truncate">{member.name}</span>
                    <Check
                      className={cn("ml-auto size-3.5", assigned ? "opacity-100" : "opacity-0")}
                      aria-hidden="true"
                    />
                  </CommandItem>
                );
              })}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

function PriorityField({
  priority,
  onPriorityChange,
}: {
  priority: Priority;
  onPriorityChange: (priority: Priority) => void;
}) {
  return (
    <Select
      value={priority}
      onValueChange={(value) => {
        if (value) onPriorityChange(value);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label="Change priority"
        className="h-7 min-w-[104px] border-transparent bg-transparent px-1 shadow-none hover:bg-muted"
      >
        <SelectValue>
          {(value: Priority) => <PriorityBadge priority={value} className="h-5" />}
        </SelectValue>
      </SelectTrigger>
      <SelectContent align="start" alignItemWithTrigger={false}>
        {PRIORITIES.map((item) => {
          const Icon = item === "urgent" ? Siren : Flag;
          return (
            <SelectItem key={item} value={item}>
              <Icon className={cn("size-3.5", priorityStyles[item].text)} aria-hidden="true" />
              {priorityStyles[item].label}
            </SelectItem>
          );
        })}
      </SelectContent>
    </Select>
  );
}

function DueDateField({
  dueDate,
  onDueDateChange,
}: {
  dueDate?: string;
  onDueDateChange: (value?: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const selected = dueDate ? new Date(dueDate) : undefined;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        className="flex h-7 max-w-full items-center gap-1.5 rounded-md px-1 text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label="Change due date"
      >
        <CalendarDays className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className={cn("truncate", !dueDate && "text-muted-foreground")}>
          {dueDate ? formatFullDate(dueDate) : "No due date"}
        </span>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-0">
        <Calendar
          mode="single"
          selected={selected}
          defaultMonth={selected}
          autoFocus
          onSelect={(date) => {
            if (!date) return;
            const atNoon = new Date(date.getFullYear(), date.getMonth(), date.getDate(), 12, 0, 0);
            onDueDateChange(atNoon.toISOString());
            setOpen(false);
          }}
        />
        {dueDate ? (
          <div className="border-t border-border/60 p-1.5">
            <Button
              variant="ghost"
              size="sm"
              className="w-full justify-start text-muted-foreground"
              onClick={() => {
                onDueDateChange(undefined);
                setOpen(false);
              }}
            >
              <X className="size-3.5" aria-hidden="true" />
              Clear due date
            </Button>
          </div>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}

function LabelChip({ label }: { label: TaskLabel }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-md border border-border/70 px-1.5 py-0.5 text-[11px] leading-none text-foreground/90">
      <span
        className="size-1.5 shrink-0 rounded-full"
        style={{ backgroundColor: label.color }}
        aria-hidden="true"
      />
      {label.name}
    </span>
  );
}

function LabelsField({
  task,
  labels,
  onToggleLabel,
}: Pick<TaskMetadataProps, "task" | "labels" | "onToggleLabel">) {
  return (
    <Popover>
      <PopoverTrigger
        className="flex h-7 max-w-full flex-wrap items-center gap-1 rounded-md px-1 text-left transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        aria-label="Edit labels"
      >
        {task.labels.length === 0 ? (
          <span className="text-[12px] text-muted-foreground">Add labels</span>
        ) : (
          task.labels.map((label) => <LabelChip key={label.id} label={label} />)
        )}
      </PopoverTrigger>
      <PopoverContent align="start" className="w-56 p-1.5">
        <p className="px-1.5 pt-1 pb-1 text-[11px] font-medium text-muted-foreground">Labels</p>
        <div className="space-y-0.5">
          {labels.map((label) => {
            const active = task.labels.some((item) => item.id === label.id);
            return (
              <button
                key={label.id}
                type="button"
                onClick={() => onToggleLabel(label)}
                aria-pressed={active}
                className="flex w-full items-center gap-2 rounded-md px-1.5 py-1.5 text-left text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
              >
                <span
                  className="size-2 shrink-0 rounded-full"
                  style={{ backgroundColor: label.color }}
                  aria-hidden="true"
                />
                <span className="flex-1 truncate">{label.name}</span>
                <Check
                  className={cn("size-3.5", active ? "opacity-100" : "opacity-0")}
                  aria-hidden="true"
                />
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function BoardLink({ board }: { board: Board }) {
  return (
    <Link
      href={`/boards/${board.id}`}
      className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-md px-1 text-[12px] transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <span
        className={cn("size-2 shrink-0 rounded-full", tintStyles[board.tint].dot)}
        aria-hidden="true"
      />
      <span className="truncate">{board.name}</span>
    </Link>
  );
}

function PullRequestField({
  pullRequestUrl,
  canEdit,
  disabledReason,
  onSave,
}: {
  pullRequestUrl?: string;
  canEdit: boolean;
  disabledReason?: string;
  onSave: (value: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = useId();
  const hintId = useId();
  const describedBy = error ? errorId : !canEdit && disabledReason ? hintId : undefined;

  function save(input: HTMLInputElement) {
    if (!canEdit) return;
    const next = input.value.trim();
    if (next === (pullRequestUrl ?? "")) {
      input.value = next;
      setError(null);
      return;
    }
    const nextError = pullRequestUrlError(next);
    if (nextError) {
      setError(nextError);
      return;
    }
    setError(null);
    input.value = next;
    onSave(next);
  }

  return (
    <div>
      <label htmlFor={inputId} className="text-[11px] text-muted-foreground">
        Pull request URL
      </label>
      <Input
        key={pullRequestUrl ?? ""}
        id={inputId}
        defaultValue={pullRequestUrl ?? ""}
        placeholder="https://github.com/org/repo/pull/123"
        disabled={!canEdit}
        title={canEdit ? undefined : disabledReason}
        spellCheck={false}
        autoComplete="off"
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy}
        onChange={() => setError(null)}
        onBlur={(event) => save(event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            event.currentTarget.blur();
          }
        }}
        className="mt-1 h-8 font-mono text-[12px] md:h-7"
      />
      {error ? (
        <p id={errorId} className="mt-1 text-[11px] text-destructive">
          {error}
        </p>
      ) : !canEdit && disabledReason ? (
        <p id={hintId} className="mt-1 text-[11px] text-muted-foreground">
          {disabledReason}
        </p>
      ) : null}
    </div>
  );
}

function DevelopmentFields(props: TaskMetadataProps) {
  return (
    <PullRequestField
      pullRequestUrl={props.task.pullRequestUrl}
      canEdit={props.canEditDeveloperFields}
      disabledReason={props.developerFieldsDisabledReason}
      onSave={props.onPullRequestUrlChange}
    />
  );
}

function DetailsFields(props: TaskMetadataProps) {
  return (
    <>
      <MetadataRow label="Assignees">
        <AssigneesField
          task={props.task}
          members={props.members}
          currentUser={props.currentUser}
          canAssignOthers={props.canAssignOthers}
          onToggleAssignee={props.onToggleAssignee}
        />
      </MetadataRow>
      <MetadataRow label="Priority">
        <PriorityField priority={props.task.priority} onPriorityChange={props.onPriorityChange} />
      </MetadataRow>
      <MetadataRow label="Due date">
        <DueDateField dueDate={props.task.dueDate} onDueDateChange={props.onDueDateChange} />
      </MetadataRow>
      <MetadataRow label="Labels">
        <LabelsField task={props.task} labels={props.labels} onToggleLabel={props.onToggleLabel} />
      </MetadataRow>
      <MetadataRow label="Created">
        <span className="inline-flex h-7 items-center px-1 text-[12px] text-muted-foreground">
          {formatFullDate(props.task.createdAt)}
        </span>
      </MetadataRow>
      <MetadataRow label="Board">
        <BoardLink board={props.board} />
      </MetadataRow>
    </>
  );
}

function AccordionRow({
  value,
  title,
  children,
}: {
  value: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <AccordionItem value={value} className="px-3">
      <AccordionTrigger className="py-2.5 text-[12px]">{title}</AccordionTrigger>
      <AccordionContent className="pb-3">{children}</AccordionContent>
    </AccordionItem>
  );
}

/**
 * Task metadata. Desktop renders a compact definition-list sidebar; mobile
 * renders the same fields inside an accordion below the checklist.
 */
export function TaskMetadata(props: TaskMetadataProps) {
  const isDeveloperTask = props.task.taskType === "developer";

  if (props.variant === "sidebar") {
    return (
      <section aria-label="Task details" className="rounded-xl border border-border/70 bg-card p-4">
        <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
          Details
        </h2>
        <dl className="mt-3 space-y-2.5">
          <DetailsFields {...props} />
        </dl>
        {isDeveloperTask ? (
          <div className="mt-4 border-t border-border/60 pt-3">
            <h2 className="text-[12px] font-semibold uppercase tracking-wide text-muted-foreground">
              Development
            </h2>
            <div className="mt-2">
              <DevelopmentFields {...props} />
            </div>
          </div>
        ) : null}
      </section>
    );
  }

  return (
    <section aria-label="Task details">
      <Accordion
        defaultValue={["assignees"]}
        className="rounded-xl border border-border/70 bg-card"
      >
        <AccordionRow value="assignees" title="Assignees">
          <AssigneesField
            task={props.task}
            members={props.members}
            currentUser={props.currentUser}
            canAssignOthers={props.canAssignOthers}
            onToggleAssignee={props.onToggleAssignee}
          />
        </AccordionRow>
        <AccordionRow value="priority" title="Priority">
          <PriorityField priority={props.task.priority} onPriorityChange={props.onPriorityChange} />
        </AccordionRow>
        <AccordionRow value="due-date" title="Due date">
          <DueDateField dueDate={props.task.dueDate} onDueDateChange={props.onDueDateChange} />
        </AccordionRow>
        {isDeveloperTask ? (
          <AccordionRow value="development" title="Development">
            <DevelopmentFields {...props} />
          </AccordionRow>
        ) : null}
        <AccordionRow value="labels" title="Labels">
          <LabelsField
            task={props.task}
            labels={props.labels}
            onToggleLabel={props.onToggleLabel}
          />
        </AccordionRow>
        <AccordionRow value="more" title="Created & board">
          <div className="space-y-1.5">
            <p className="px-1 text-[12px] text-muted-foreground">
              Created {formatFullDate(props.task.createdAt)}
            </p>
            <BoardLink board={props.board} />
          </div>
        </AccordionRow>
      </Accordion>
    </section>
  );
}
