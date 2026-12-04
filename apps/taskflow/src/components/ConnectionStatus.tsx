import type { ConnectionStatus as Status } from "../lib/types";

const LABELS: Record<Status, string> = {
  live: "Live",
  connecting: "Connecting",
  offline: "Offline",
};

const DESCRIPTIONS: Record<Status, string> = {
  live: "Supabase Realtime is connected.",
  connecting: "Connecting to Supabase Realtime.",
  offline: "Supabase Realtime is offline. The board catches up when the connection returns.",
};

export function ConnectionPill({ status }: { status: Status }) {
  return (
    <span
      className="conn"
      data-status={status}
      role="status"
      title={DESCRIPTIONS[status]}
      aria-label={`Realtime ${LABELS[status].toLowerCase()}`}
    >
      <span className="conn__dot" aria-hidden="true" />
      <span className="conn__label">{LABELS[status]}</span>
    </span>
  );
}

export function ConnectionNote({ status }: { status: Status }) {
  return (
    <span className="conn-note" data-status={status} title={DESCRIPTIONS[status]}>
      <span className="conn__dot" aria-hidden="true" />
      Realtime {LABELS[status].toLowerCase()}
    </span>
  );
}
