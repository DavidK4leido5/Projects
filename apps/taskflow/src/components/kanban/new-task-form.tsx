import { useLayoutEffect } from "react";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Plus, X } from "lucide-react";
import { z } from "zod";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ResponsiveModal } from "@/components/shared/responsive-modal";
import { cn } from "@/lib/utils";
import {
  getAvatarGradient,
  getInitials,
  getPriorityLabel,
  getTaskStatusLabel,
} from "@/lib/task-utils";
import { PRIORITIES, TASK_STATUSES, TASK_TYPES } from "@/types/task";
import type { Member, Priority, TaskLabel, TaskStatus, TaskType } from "@/types/task";
import type { NewTaskValues } from "./types";

const newTaskSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Give the task a title")
    .max(120, "Keep the title under 120 characters"),
  subtitle: z.string().trim().max(160, "Keep the subtitle under 160 characters"),
  description: z.string().trim().max(2000, "Keep the description under 2000 characters"),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(PRIORITIES),
  taskType: z.enum(TASK_TYPES),
  pullRequestUrl: z.string().trim(),
  dueDate: z.string(),
  assigneeIds: z.array(z.string()),
  labelIds: z.array(z.string()),
  checklist: z.array(
    z.object({
      label: z.string().trim().min(1, "Add a label"),
      completed: z.boolean(),
    }),
  ),
});

type NewTaskFormValues = z.infer<typeof newTaskSchema>;

const TASK_TYPE_LABELS: Record<TaskType, string> = {
  generic: "Generic",
  developer: "Developer",
};

function makeDefaults(status: TaskStatus): NewTaskFormValues {
  return {
    title: "",
    subtitle: "",
    description: "",
    status,
    priority: "medium",
    taskType: "generic",
    pullRequestUrl: "",
    dueDate: "",
    assigneeIds: [],
    labelIds: [],
    checklist: [],
  };
}

interface NewTaskFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultStatus: TaskStatus;
  members: Member[];
  labels: TaskLabel[];
  /** INTEGRATION: replace with the create-task server action / API call, then revalidate the board. */
  onCreateTask: (values: NewTaskValues) => void;
}

export function NewTaskForm({
  open,
  onOpenChange,
  defaultStatus,
  members,
  labels,
  onCreateTask,
}: NewTaskFormProps) {
  const form = useForm<NewTaskFormValues>({
    resolver: zodResolver(newTaskSchema),
    defaultValues: makeDefaults(defaultStatus),
  });
  const checklist = useFieldArray({ control: form.control, name: "checklist" });
  const taskType = useWatch({ control: form.control, name: "taskType" });

  useLayoutEffect(() => {
    if (open) form.reset(makeDefaults(defaultStatus));
  }, [open, defaultStatus, form]);

  function onSubmit(values: NewTaskFormValues) {
    // INTEGRATION: onCreateTask should call the create-task mutation and revalidate.
    onCreateTask({
      title: values.title.trim(),
      subtitle: values.subtitle.trim() || undefined,
      description: values.description.trim() || undefined,
      status: values.status,
      priority: values.priority,
      taskType: values.taskType,
      pullRequestUrl:
        values.taskType === "developer" ? values.pullRequestUrl.trim() || undefined : undefined,
      dueDate: values.dueDate ? new Date(`${values.dueDate}T12:00:00`).toISOString() : undefined,
      assigneeIds: values.assigneeIds,
      labelIds: values.labelIds,
      checklist: values.checklist
        .filter((item) => item.label.trim().length > 0)
        .map((item) => ({ label: item.label.trim(), completed: item.completed })),
    });
    onOpenChange(false);
  }

  return (
    <ResponsiveModal
      open={open}
      onOpenChange={onOpenChange}
      title="New task"
      description="Add a task to this board."
      footer={
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            form="new-task-form"
            className="bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-900 dark:hover:bg-neutral-200"
          >
            Create task
          </Button>
        </div>
      }
    >
      <Form {...form}>
        <form
          id="new-task-form"
          onSubmit={form.handleSubmit(onSubmit)}
          className="flex flex-col gap-3.5"
          noValidate
        >
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Title</FormLabel>
                <FormControl>
                  <Input autoFocus placeholder="What needs to happen?" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="subtitle"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Subtitle</FormLabel>
                <FormControl>
                  <Input placeholder="Optional context line" {...field} />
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
                <FormLabel>Description</FormLabel>
                <FormControl>
                  <Textarea rows={3} placeholder="Notes, links, acceptance criteria" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <FormField
              control={form.control}
              name="status"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Status</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue>
                          {(value) => getTaskStatusLabel(value as TaskStatus)}
                        </SelectValue>
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {TASK_STATUSES.map((status) => (
                        <SelectItem key={status} value={status}>
                          {getTaskStatusLabel(status)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="priority"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Priority</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue>{(value) => getPriorityLabel(value as Priority)}</SelectValue>
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {PRIORITIES.map((priority: Priority) => (
                        <SelectItem key={priority} value={priority}>
                          {getPriorityLabel(priority)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="dueDate"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Due date</FormLabel>
                  <FormControl>
                    <Input type="date" {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="taskType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Task type</FormLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <FormControl>
                      <SelectTrigger size="sm" className="w-full">
                        <SelectValue>{(value) => TASK_TYPE_LABELS[value as TaskType]}</SelectValue>
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {TASK_TYPES.map((type) => (
                        <SelectItem key={type} value={type}>
                          {TASK_TYPE_LABELS[type]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

            {taskType === "developer" ? (
              <FormField
                control={form.control}
                name="pullRequestUrl"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Pull request URL</FormLabel>
                    <FormControl>
                      <Input
                        type="url"
                        placeholder="https://github.com/org/repo/pull/123"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            ) : null}
          </div>

          <FormField
            control={form.control}
            name="assigneeIds"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Assignees</FormLabel>
                <div className="flex flex-wrap gap-1.5">
                  {members.map((member) => {
                    const active = field.value.includes(member.id);
                    return (
                      <button
                        key={member.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          field.onChange(
                            active
                              ? field.value.filter((id) => id !== member.id)
                              : [...field.value, member.id],
                          )
                        }
                        className={cn(
                          "inline-flex h-7 items-center gap-1.5 rounded-full border py-0.5 pr-2.5 pl-1 text-[11px] font-medium transition-colors",
                          active
                            ? "border-foreground/20 bg-foreground text-background"
                            : "border-border text-muted-foreground hover:text-foreground",
                        )}
                      >
                        <Avatar size="sm" className="size-5">
                          {member.avatarUrl ? (
                            <AvatarImage src={member.avatarUrl} alt={member.name} />
                          ) : null}
                          <AvatarFallback
                            className={cn(
                              "bg-gradient-to-br text-[9px] font-semibold",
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
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="labelIds"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Labels</FormLabel>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((label) => {
                    const active = field.value.includes(label.id);
                    return (
                      <button
                        key={label.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() =>
                          field.onChange(
                            active
                              ? field.value.filter((id) => id !== label.id)
                              : [...field.value, label.id],
                          )
                        }
                        className={cn(
                          "inline-flex h-6 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium transition-colors",
                          active
                            ? "border-foreground/20 bg-muted text-foreground"
                            : "border-border text-muted-foreground hover:text-foreground",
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
              </FormItem>
            )}
          />

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium">Checklist</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                onClick={() => checklist.append({ label: "", completed: false })}
              >
                <Plus className="size-3" aria-hidden="true" />
                Add item
              </Button>
            </div>
            {checklist.fields.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                Optional. Break the task into a few steps.
              </p>
            ) : (
              <div className="flex flex-col gap-1.5">
                {checklist.fields.map((item, index) => (
                  <div key={item.id} className="flex items-start gap-1.5">
                    <FormField
                      control={form.control}
                      name={`checklist.${index}.completed`}
                      render={({ field }) => (
                        <Checkbox
                          checked={field.value}
                          onCheckedChange={(checked) => field.onChange(checked)}
                          className="mt-2"
                          aria-label={`Mark checklist item ${index + 1} complete`}
                        />
                      )}
                    />
                    <FormField
                      control={form.control}
                      name={`checklist.${index}.label`}
                      render={({ field }) => (
                        <FormItem className="flex-1 gap-1">
                          <FormControl>
                            <Input placeholder="Checklist item" {...field} />
                          </FormControl>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      aria-label={`Remove checklist item ${index + 1}`}
                      onClick={() => checklist.remove(index)}
                      className="mt-0.5 text-muted-foreground"
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </form>
      </Form>
    </ResponsiveModal>
  );
}
