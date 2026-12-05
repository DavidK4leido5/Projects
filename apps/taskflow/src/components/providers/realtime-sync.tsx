import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import {
  invalidateAllForReconnect,
  invalidateForRealtimeChange,
  type RealtimeRow,
} from "@/lib/query-invalidation";
import { supabase } from "@/lib/supabase";
import { useSessionStore } from "@/stores/session-store";

const TABLES = [
  "boards",
  "tasks",
  "checklist_items",
  "task_labels",
  "comments",
  "task_assignees",
  "labels",
  "task_activity",
  "attachments",
  "task_watchers",
  "board_members",
  "workspace_members",
  "profiles",
] as const;

/**
 * Debounce families. Events inside one family share a single trailing timer so
 * a burst (a task move touches tasks, checklist_items, task_activity) still
 * produces one refetch per affected query scope, while unrelated families do
 * not delay each other.
 */
const FAMILY_BY_TABLE: Record<string, string> = {
  boards: "workspace",
  tasks: "workspace",
  checklist_items: "workspace",
  task_labels: "workspace",
  task_assignees: "workspace",
  labels: "workspace",
  task_watchers: "workspace",
  comments: "comments",
  task_activity: "comments",
  attachments: "attachments",
  board_members: "board-members",
  workspace_members: "workspace-members",
  profiles: "workspace-members",
  notifications: "notifications",
};

const DEBOUNCE_MS = 120;

interface PendingChange {
  table: string;
  row: RealtimeRow;
}

function rowFromPayload(payload: { new?: unknown; old?: unknown }): RealtimeRow {
  const raw = (payload.new ?? payload.old) as RealtimeRow | null | undefined;
  if (!raw || typeof raw !== "object") return {};
  return {
    task_id: raw.task_id ?? null,
    board_id: raw.board_id ?? null,
  };
}

/**
 * Realtime bridge. The semantic map in query-invalidation decides which query
 * families each table change touches; this component only batches events and
 * scopes them by the changed row (task/board), never invalidating everything on
 * every event.
 *
 * On a reconnect the socket may have missed events while it was down, so one
 * full refresh (all families) runs after each re-SUBSCRIBED transition.
 */
export function RealtimeSync() {
  const queryClient = useQueryClient();
  const userId = useSessionStore((state) => state.userId);

  useEffect(() => {
    if (!userId) return;

    const pending = new Map<string, Map<string, PendingChange>>();
    const timers = new Map<string, number>();
    let everSubscribed = false;
    let missedEvents = false;

    function flushFamily(family: string) {
      timers.delete(family);
      const batch = pending.get(family);
      pending.delete(family);
      if (!batch) return;
      for (const { table, row } of batch.values()) {
        invalidateForRealtimeChange(queryClient, table, row);
      }
    }

    function enqueue(table: string, row: RealtimeRow) {
      const family = FAMILY_BY_TABLE[table] ?? "workspace";
      let batch = pending.get(family);
      if (!batch) {
        batch = new Map<string, PendingChange>();
        pending.set(family, batch);
      }
      batch.set(`${table}:${row.task_id ?? ""}:${row.board_id ?? ""}`, { table, row });

      const existing = timers.get(family);
      if (existing !== undefined) window.clearTimeout(existing);
      timers.set(
        family,
        window.setTimeout(() => flushFamily(family), DEBOUNCE_MS),
      );
    }

    let channel = supabase.channel("taskflow-realtime");

    for (const table of TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "taskflow", table },
        (payload) => enqueue(table, rowFromPayload(payload)),
      );
    }

    // RLS plus the user_id filter keeps notification events scoped to this user.
    channel = channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "taskflow",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => enqueue("notifications", rowFromPayload(payload)),
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "taskflow",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => enqueue("notifications", rowFromPayload(payload)),
      );

    channel.subscribe((status) => {
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) {
        // The first SUBSCRIBED is the initial join; later ones follow a
        // reconnect (or a failed join), where events may have been missed.
        if (everSubscribed || missedEvents) invalidateAllForReconnect(queryClient);
        everSubscribed = true;
        missedEvents = false;
        return;
      }
      missedEvents = true;
    });

    return () => {
      for (const timer of timers.values()) window.clearTimeout(timer);
      timers.clear();
      pending.clear();
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  return null;
}
