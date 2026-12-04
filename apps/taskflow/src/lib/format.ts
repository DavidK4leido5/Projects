const relativeFormatter = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });

const RELATIVE_UNITS: Array<[Intl.RelativeTimeFormatUnit, number]> = [
  ["year", 365 * 24 * 60 * 60 * 1000],
  ["month", 30 * 24 * 60 * 60 * 1000],
  ["day", 24 * 60 * 60 * 1000],
  ["hour", 60 * 60 * 1000],
  ["minute", 60 * 1000],
];

export function formatRelativeTime(iso: string): string {
  const timestamp = new Date(iso).getTime();

  if (Number.isNaN(timestamp)) {
    return "";
  }

  const difference = timestamp - Date.now();
  const magnitude = Math.abs(difference);

  for (const [unit, unitMs] of RELATIVE_UNITS) {
    if (magnitude >= unitMs) {
      return relativeFormatter.format(Math.round(difference / unitMs), unit);
    }
  }

  return "just now";
}

export function formatDateHeading(date: Date = new Date()): string {
  return new Intl.DateTimeFormat(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function formatFullDate(iso: string): string {
  const date = new Date(iso);

  if (Number.isNaN(date.getTime())) {
    return "";
  }

  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export interface DueDateInfo {
  date: string;
  time: string | null;
  overdue: boolean;
}

export function formatDueDate(iso: string): DueDateInfo | null {
  const due = new Date(iso);

  if (Number.isNaN(due.getTime())) {
    return null;
  }

  const hasTime = due.getHours() !== 0 || due.getMinutes() !== 0;
  const date = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" }).format(due);
  const time = hasTime
    ? new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" }).format(due)
    : null;

  const endOfDay = new Date(due);
  endOfDay.setHours(23, 59, 59, 999);
  const overdue = (hasTime ? due : endOfDay).getTime() < Date.now();

  return { date, time, overdue };
}
