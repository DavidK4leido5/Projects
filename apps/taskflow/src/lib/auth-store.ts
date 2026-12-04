import { useSyncExternalStore } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "./supabase";

type SessionState = Session | null | undefined;

let state: SessionState = undefined;
let started = false;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function start() {
  if (started) return;
  started = true;

  void supabase.auth.getSession().then(({ data }) => {
    state = data.session;
    emit();
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    state = session;
    emit();
  });
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  start();
  return () => listeners.delete(listener);
}

function getSnapshot(): SessionState {
  return state;
}

export function useSession(): SessionState {
  return useSyncExternalStore(subscribe, getSnapshot, () => undefined);
}
