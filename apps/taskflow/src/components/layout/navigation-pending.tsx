import { useEffect, useState } from "react";

/**
 * Navigation pending visuals. Router state only (useNavigation in the shell);
 * nothing here reads or writes a store.
 *
 * - the progress bar appears immediately so a click, however fast, is
 *   acknowledged before the destination chunk resolves;
 * - the destination skeleton waits ~130ms so a fast route swap never flashes
 *   placeholder chrome.
 */
export const SKELETON_DELAY_MS = 130;

const PROGRESS_KEYFRAMES = `@keyframes taskflow-route-progress {
  from { transform: scaleX(0.04); }
  55% { transform: scaleX(0.58); }
  to { transform: scaleX(0.86); }
}`;

const PROGRESS_ANIMATION =
  "animate-[taskflow-route-progress_2.4s_cubic-bezier(0.12,0.8,0.24,1)_forwards]";

/** 2px top bar. Rendered only while a navigation is in flight. */
export function NavigationProgressBar({ active }: { active: boolean }) {
  if (!active) return null;

  return (
    <>
      <style>{PROGRESS_KEYFRAMES}</style>
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 overflow-hidden bg-primary/15"
      >
        <div
          className={`h-full w-full origin-left bg-primary ${PROGRESS_ANIMATION} motion-reduce:animate-none`}
        />
      </div>
    </>
  );
}

/**
 * True once `active` has been true for `delayMs`. Flips back on the same
 * render that `active` becomes false so stale skeletons never linger.
 */
export function useDelayedFlag(active: boolean, delayMs = SKELETON_DELAY_MS): boolean {
  const [elapsed, setElapsed] = useState(false);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => setElapsed(true), delayMs);
    return () => {
      window.clearTimeout(timer);
      setElapsed(false);
    };
  }, [active, delayMs]);

  return active && elapsed;
}
