import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase";
import type { Member } from "@/types/task";

interface TypingPayload {
  userId: string;
  name: string;
}

interface TypingEntry {
  name: string;
  until: number;
}

export function useTypingPresence(taskId: string, currentUser: Member) {
  const [typers, setTypers] = useState<TypingEntry[]>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    const channel = supabase.channel("task-typing:" + taskId, {
      config: { broadcast: { self: false } },
    });
    channel.on("broadcast", { event: "typing" }, ({ payload }) => {
      const data = payload as TypingPayload;
      if (!data?.userId || data.userId === currentUser.id) return;
      setTypers((current) => {
        const next = current.filter((item) => item.name !== data.name);
        next.push({ name: data.name, until: Date.now() + 4000 });
        return next;
      });
    });
    channel.subscribe();
    channelRef.current = channel;
    const timer = window.setInterval(() => {
      setTypers((current) => current.filter((item) => item.until > Date.now()));
    }, 1000);
    return () => {
      window.clearInterval(timer);
      void supabase.removeChannel(channel);
      channelRef.current = null;
    };
  }, [currentUser.id, taskId]);

  const notifyTyping = useCallback(() => {
    const now = Date.now();
    if (now - lastSent.current < 1800) return;
    lastSent.current = now;
    void channelRef.current?.send({
      type: "broadcast",
      event: "typing",
      payload: { userId: currentUser.id, name: currentUser.name },
    });
  }, [currentUser.id, currentUser.name]);

  return { typers, notifyTyping };
}

export function TypingIndicator({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  const text =
    names.length === 1
      ? names[0] + " is typing…"
      : names.slice(0, 2).join(", ") +
        (names.length > 2 ? " and others are typing…" : " are typing…");
  return (
    <p
      className="border-t border-border/50 px-4 py-1.5 text-[10px] text-muted-foreground"
      aria-live="polite"
    >
      {text}
    </p>
  );
}
