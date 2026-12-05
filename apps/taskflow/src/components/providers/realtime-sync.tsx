import { useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { notificationKeys } from "@/hooks/use-notifications";
import { workspaceKey } from "@/hooks/use-workspace";
import { useSession } from "@/lib/auth-store";
import { supabase } from "@/lib/supabase";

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

export function RealtimeSync() {
  const queryClient = useQueryClient();
  const session = useSession();
  const userId = session?.user.id;
  const timer = useRef<number | null>(null);

  useEffect(() => {
    const invalidate = () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => {
        void queryClient.invalidateQueries({ queryKey: workspaceKey });
        void queryClient.invalidateQueries({ queryKey: ["comments"] });
        void queryClient.invalidateQueries({ queryKey: ["thread"] });
        void queryClient.invalidateQueries({ queryKey: ["task-attachments"] });
        void queryClient.invalidateQueries({ queryKey: ["board-members"] });
        void queryClient.invalidateQueries({ queryKey: ["workspace-members"] });
      }, 120);
    };

    let channel = supabase.channel("taskflow-realtime");
    for (const table of TABLES) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "taskflow", table },
        (payload) => {
          const row = (payload.new ?? payload.old) as { task_id?: string } | null;
          if (row?.task_id) {
            void queryClient.invalidateQueries({ queryKey: ["comments", row.task_id] });
          }
          invalidate();
        },
      );
    }

    // RLS plus the user_id filter keeps notification events scoped to this user.
    if (userId) {
      const filter = `user_id=eq.${userId}`;
      const invalidateNotifications = () => {
        void queryClient.invalidateQueries({ queryKey: notificationKeys.root });
      };
      channel = channel
        .on(
          "postgres_changes",
          { event: "INSERT", schema: "taskflow", table: "notifications", filter },
          invalidateNotifications,
        )
        .on(
          "postgres_changes",
          { event: "UPDATE", schema: "taskflow", table: "notifications", filter },
          invalidateNotifications,
        );
    }

    channel.subscribe();

    return () => {
      if (timer.current !== null) window.clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [queryClient, userId]);

  return null;
}
