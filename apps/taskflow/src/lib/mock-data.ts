import { addDays, subDays, subHours } from "date-fns";
import type { Board, BoardKind, BoardTint } from "@/types/board";
import type { Member, Priority, Task, TaskLabel, TaskStatus } from "@/types/task";
import { withBoardStats } from "./board-utils";

export const currentUser: Member = {
  id: "member-maya",
  name: "Maya Chen",
};

export const workspace = {
  name: "Taskflow",
  label: "Northstar Studio",
};

export const members: Member[] = [
  currentUser,
  { id: "member-alex", name: "Alex Rivera" },
  { id: "member-noah", name: "Noah Williams" },
  { id: "member-priya", name: "Priya Shah" },
  { id: "member-leo", name: "Leo Martins" },
  { id: "member-hana", name: "Hana Sato" },
  { id: "member-owen", name: "Owen Brooks" },
  { id: "member-iris", name: "Iris Kim" },
];

export const labels: TaskLabel[] = [
  { id: "label-design", name: "Design", color: "#7667c8" },
  { id: "label-engineering", name: "Engineering", color: "#4f7eae" },
  { id: "label-content", name: "Content", color: "#b98034" },
  { id: "label-ops", name: "Operations", color: "#5e8a68" },
  { id: "label-research", name: "Research", color: "#a05b85" },
  { id: "label-client", name: "Client", color: "#b06a4a" },
];

const BASE_DATE = new Date("2026-12-04T09:00:00.000Z");

interface BoardSeed {
  id: string;
  name: string;
  description: string;
  kind: BoardKind;
  icon: string;
  tint: BoardTint;
  pinned: boolean;
  contexts: string[];
  members: Member[];
  taskTitles: string[];
}

const boardSeeds: BoardSeed[] = [
  {
    id: "product-launch",
    name: "Product Launch",
    description: "The final mile for the winter release. Keep every launch workstream visible.",
    kind: "project",
    icon: "Rocket",
    tint: "violet",
    pinned: true,
    contexts: ["Launch · GTM", "Release readiness", "Pricing", "Partner comms"],
    members: [members[0], members[1], members[3], members[5]],
    taskTitles: [
      "Finalize launch narrative",
      "Pressure-test pricing page",
      "Record the 90-second product demo",
      "Ship API migration notes",
      "Brief the partner success team",
      "QA the onboarding email sequence",
      "Lock the launch-day runbook",
      "Refresh the press kit",
      "Set up analytics dashboards",
      "Schedule the founder AMA",
    ],
  },
  {
    id: "website-refresh",
    name: "Website Refresh",
    description: "A quieter, faster marketing site with a sharper product story.",
    kind: "team",
    icon: "Globe2",
    tint: "blue",
    pinned: true,
    contexts: ["Homepage", "Product pages", "Design system", "Performance"],
    members: [members[0], members[2], members[4], members[6]],
    taskTitles: [
      "Rewrite the homepage hero",
      "Design the customer proof section",
      "Build the responsive pricing table",
      "Audit the current navigation",
      "Prepare final copy for review",
      "Optimize hero image delivery",
      "QA the mobile menu",
      "Map redirects from the old site",
      "Review accessibility contrast",
    ],
  },
  {
    id: "client-onboarding",
    name: "Client Onboarding",
    description: "A repeatable, low-friction first week for every new account.",
    kind: "team",
    icon: "Handshake",
    tint: "green",
    pinned: false,
    contexts: ["Kickoff", "Setup", "Training", "Handoff"],
    members: [members[1], members[3], members[7]],
    taskTitles: [
      "Send the welcome kit",
      "Schedule the kickoff call",
      "Collect brand assets",
      "Configure the shared workspace",
      "Draft the 30-day success plan",
      "Run the admin training session",
      "Confirm the data import",
      "Share the week-one recap",
    ],
  },
  {
    id: "q4-marketing",
    name: "Q4 Marketing",
    description: "Campaign planning, field events, and the end-of-year content push.",
    kind: "project",
    icon: "Megaphone",
    tint: "amber",
    pinned: true,
    contexts: ["Campaigns", "Events", "Content", "Demand gen"],
    members: [members[0], members[2], members[5], members[7]],
    taskTitles: [
      "Lock the December campaign calendar",
      "Draft the customer story series",
      "Book the industry roundtable",
      "Build the webinar landing page",
      "Write the nurture email sequence",
      "Review paid social creative",
      "Prepare the partner co-marketing brief",
      "Set campaign tracking parameters",
      "Plan the year-in-review post",
    ],
  },
  {
    id: "personal-errands",
    name: "Personal Errands",
    description: "The small, real-life list that keeps the rest of the week moving.",
    kind: "personal",
    icon: "Sparkles",
    tint: "pink",
    pinned: false,
    contexts: ["Home", "Health", "Admin", "Weekend"],
    members: [members[0]],
    taskTitles: [
      "Book the dentist appointment",
      "Renew the apartment lease",
      "Pick up the framed prints",
      "Plan the weekend grocery run",
      "Update the travel documents",
      "Schedule the car service",
    ],
  },
  {
    id: "design-system",
    name: "Design System",
    description: "Shared tokens, components, and documentation for the product surface.",
    kind: "team",
    icon: "Shapes",
    tint: "violet",
    pinned: false,
    contexts: ["Tokens", "Components", "Docs", "Governance"],
    members: [members[0], members[2], members[4]],
    taskTitles: [
      "Consolidate spacing tokens",
      "Document the empty state pattern",
      "Audit button variants",
      "Publish the component changelog",
      "Review dark-mode contrast",
      "Add form error examples",
      "Migrate the legacy table",
      "Prepare the design system office hours",
    ],
  },
  {
    id: "support-operations",
    name: "Support Operations",
    description: "Response quality, queue hygiene, and the weekly support review.",
    kind: "team",
    icon: "Headphones",
    tint: "slate",
    pinned: false,
    contexts: ["Queue", "Macros", "Escalations", "Review"],
    members: [members[1], members[5], members[6]],
    taskTitles: [
      "Triage the weekend backlog",
      "Rewrite the refund macro",
      "Review escalated accounts",
      "Update the incident response guide",
      "Clean up stale tickets",
      "Publish the weekly support digest",
      "Test the new handoff flow",
    ],
  },
  {
    id: "hiring-pipeline",
    name: "Hiring Pipeline",
    description: "A small, deliberate hiring sprint for the product and design team.",
    kind: "team",
    icon: "UserRoundPlus",
    tint: "rose",
    pinned: false,
    contexts: ["Sourcing", "Interviews", "Debrief", "Offers"],
    members: [members[0], members[3], members[7]],
    taskTitles: [
      "Refresh the senior designer scorecard",
      "Review the sourcing shortlist",
      "Schedule the panel interviews",
      "Draft the take-home prompt",
      "Collect interviewer feedback",
      "Prepare the offer approval",
      "Send candidate experience survey",
    ],
  },
  {
    id: "content-calendar",
    name: "Content Calendar",
    description: "Editorial planning for the stories, guides, and product notes we publish.",
    kind: "project",
    icon: "CalendarDays",
    tint: "green",
    pinned: false,
    contexts: ["Editorial", "SEO", "Product notes", "Social"],
    members: [members[2], members[5], members[6]],
    taskTitles: [
      "Plan the January editorial themes",
      "Edit the onboarding guide",
      "Publish the changelog roundup",
      "Brief the customer interview",
      "Outline the SEO cluster",
      "Review the social calendar",
      "Commission the illustration set",
      "Schedule the newsletter send",
    ],
  },
  {
    id: "side-projects",
    name: "Side Projects",
    description: "Small experiments and loose ideas that deserve a little momentum.",
    kind: "personal",
    icon: "FlaskConical",
    tint: "blue",
    pinned: false,
    contexts: ["Experiment", "Reading", "Prototype", "Learning"],
    members: [members[0], members[4]],
    taskTitles: [
      "Prototype the reading tracker",
      "Finish the typography essay",
      "Try the local-first sync demo",
      "Sketch the portfolio refresh",
      "Read the distributed systems notes",
      "Plan the weekend build session",
    ],
  },
];

const statusCycle: TaskStatus[] = [
  "backlog",
  "todo",
  "in_progress",
  "in_review",
  "done",
  "todo",
  "in_progress",
  "backlog",
  "done",
  "in_review",
];

const priorityCycle: Priority[] = [
  "medium",
  "high",
  "low",
  "urgent",
  "medium",
  "high",
  "low",
  "medium",
  "urgent",
  "low",
];

const dueOffsets = [3, -2, 0, 7, 1, 12, 5, -1, null, 2];

const checklistSets = [
  ["Draft the first version", "Review with a teammate", "Resolve comments", "Ship the final pass"],
  ["Collect the inputs", "Make the decision", "Document the outcome"],
  [
    "Write the brief",
    "Align on the scope",
    "Schedule the work",
    "Share the update",
    "Close the loop",
  ],
  ["Audit what exists", "Identify the gaps", "Prepare the recommendation", "Review and hand off"],
  ["Sketch the direction", "Build the rough cut", "Test the edge cases"],
  ["Draft the outline", "Add examples", "Edit for clarity"],
];

function checklistFor(seed: BoardSeed, index: number): Task["checklist"] {
  if (index === 5) return [];
  const labelsForTask =
    checklistSets[(index + seed.name.length) % checklistSets.length] ?? checklistSets[0]!;
  return labelsForTask.map((label, itemIndex) => ({
    id: `${seed.id}-t${index + 1}-c${itemIndex + 1}`,
    label,
    completed: false,
  }));
}

function completeChecklist(task: Task, index: number): Task["checklist"] {
  const total = task.checklist.length;
  const completed =
    task.status === "done"
      ? total
      : task.status === "in_review"
        ? Math.max(total - 1, 0)
        : task.status === "in_progress"
          ? Math.min(2, total)
          : task.status === "todo"
            ? index % 2
            : 0;
  return task.checklist.map((item, itemIndex) => ({
    ...item,
    completed: itemIndex < completed,
  }));
}

function makeTasks(seed: BoardSeed): Task[] {
  return seed.taskTitles.map((title, index) => {
    const status = statusCycle[index % statusCycle.length] ?? "todo";
    const priority = priorityCycle[index % priorityCycle.length] ?? "medium";
    const dueOffset = dueOffsets[index % dueOffsets.length];
    const assigneeCount = seed.members.length === 1 ? 1 : index % 3 === 0 ? 2 : 1;
    const assignees = Array.from(
      { length: assigneeCount },
      (_, offset) => seed.members[(index + offset) % seed.members.length]!,
    );
    const context = seed.contexts[index % seed.contexts.length] ?? seed.name;
    const baseTask: Task = {
      id: `${seed.id}-t${index + 1}`,
      boardId: seed.id,
      title,
      subtitle: context,
      description: `${title}. Keep the work small enough to move this week, and leave enough context for the next person to pick it up without a meeting.`,
      status,
      priority,
      assignees,
      labels: (() => {
        const primary = labels[(index + seed.name.length) % labels.length]!;
        const secondary = labels[(index + 2) % labels.length]!;
        return index % 4 === 0 && secondary.id !== primary.id ? [primary, secondary] : [primary];
      })(),
      dueDate: dueOffset === null ? undefined : addDays(BASE_DATE, dueOffset).toISOString(),
      checklist: checklistFor(seed, index),
      commentsCount: (index * 3 + 1) % 9,
      attachmentsCount: index % 4 === 0 ? (index % 3) + 1 : 0,
      createdAt: subDays(BASE_DATE, 18 - index).toISOString(),
      activity: [
        {
          id: `${seed.id}-t${index + 1}-a1`,
          text: `created this task in ${seed.name}`,
          at: subDays(BASE_DATE, 6 + (index % 4)).toISOString(),
          actor: seed.members[index % seed.members.length],
        },
        {
          id: `${seed.id}-t${index + 1}-a2`,
          text:
            index % 2 === 0
              ? "moved this to its current column"
              : "left a comment on the latest update",
          at: subHours(BASE_DATE, 4 + index).toISOString(),
          actor: seed.members[(index + 1) % seed.members.length],
        },
      ],
    };
    return { ...baseTask, checklist: completeChecklist(baseTask, index) };
  });
}

const seededTasks = boardSeeds.flatMap((seed) => makeTasks(seed));

export const tasks: Task[] = seededTasks;

export const boards: Board[] = boardSeeds.map((seed, boardIndex) => {
  const boardTasks = seededTasks.filter((task) => task.boardId === seed.id);
  const board: Omit<Board, "taskCounts" | "progress"> = {
    id: seed.id,
    name: seed.name,
    description: seed.description,
    kind: seed.kind,
    icon: seed.icon,
    tint: seed.tint,
    pinned: seed.pinned,
    archived: false,
    members: seed.members,
    updatedAt: subHours(BASE_DATE, boardIndex * 7 + 1).toISOString(),
    createdBy: currentUser.id,
  };
  return withBoardStats(board, boardTasks);
});

export function getBoardById(boardId: string): Board | undefined {
  return boards.find((board) => board.id === boardId);
}

export function getTaskById(taskId: string): Task | undefined {
  return tasks.find((task) => task.id === taskId);
}

export function getTasksForBoard(boardId: string): Task[] {
  return tasks.filter((task) => task.boardId === boardId);
}
