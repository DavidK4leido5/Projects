import { useCallback, useEffect, useRef, useState } from "react";

const SEARCH_DEBOUNCE_MS = 250;

export interface SearchDraft {
  /** Controlled input value; updates on every keystroke. */
  value: string;
  /** Type handler: updates the input now, commits to the URL after a pause. */
  setValue: (value: string) => void;
  /** Immediate commit (clear buttons, presets). */
  commit: (value: string) => void;
}

/**
 * Controlled search input backed by a URL param. Typing stays local and
 * debounced; external URL changes (back/forward, preset buttons) flow back into
 * the input. Filters never disappear between keystrokes.
 */
export function useSearchDraft(
  committedValue: string,
  onCommit: (value: string) => void,
  delay = SEARCH_DEBOUNCE_MS,
): SearchDraft {
  const [value, setValueState] = useState(committedValue);
  const committedRef = useRef(committedValue);
  const onCommitRef = useRef(onCommit);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    onCommitRef.current = onCommit;
  }, [onCommit]);

  useEffect(() => {
    if (committedValue === committedRef.current) return;
    committedRef.current = committedValue;
    setValueState(committedValue);
  }, [committedValue]);

  const cancelTimer = useCallback(() => {
    if (timerRef.current === null) return;
    window.clearTimeout(timerRef.current);
    timerRef.current = null;
  }, []);

  const commit = useCallback(
    (next: string) => {
      cancelTimer();
      committedRef.current = next;
      setValueState(next);
      onCommitRef.current(next);
    },
    [cancelTimer],
  );

  const setValue = useCallback(
    (next: string) => {
      setValueState(next);
      cancelTimer();
      timerRef.current = window.setTimeout(() => {
        timerRef.current = null;
        committedRef.current = next;
        onCommitRef.current(next);
      }, delay);
    },
    [cancelTimer, delay],
  );

  useEffect(() => {
    return cancelTimer;
  }, [cancelTimer]);

  return { value, setValue, commit };
}
