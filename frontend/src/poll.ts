import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "./api";

/** How often each surface asks for its state, so an advance shows everywhere within a second. */
export const POLL_MS = 500;
/** How long requests must keep failing before a surface says it has lost its connection. */
export const LOST_AFTER_MS = 5000;

export interface Polled<T> {
  data?: T;
  error?: Error;
  /** Requests have failed for LOST_AFTER_MS, as when the tunnel restarts at a new address. */
  lost: boolean;
  /** Show a fresher state at once, such as the response to an action. */
  replace: (data: T) => void;
}

/**
 * Load now, then again POLL_MS after each answer. Stops after a 4xx, which asking again won't fix.
 * Any other failure keeps asking, and is reported as `lost` once failures have lasted LOST_AFTER_MS.
 * `load` must keep its identity between renders (wrap it in useCallback).
 */
export function usePoll<T>(load: () => Promise<T>): Polled<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const [lost, setLost] = useState(false);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // Set at the first failure in a row; cleared by the next success.
    let lostTimer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const next = await loadRef.current();
        if (stopped) return;
        setData(next);
        setError(undefined);
        clearTimeout(lostTimer);
        lostTimer = undefined;
        setLost(false);
      } catch (e) {
        if (stopped) return;
        setError(e as Error);
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) return;
        lostTimer ??= setTimeout(() => setLost(true), LOST_AFTER_MS);
      }
      timer = setTimeout(tick, POLL_MS);
    }

    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(lostTimer);
    };
  }, [load]);

  const replace = useCallback((next: T) => setData(next), []);
  return { data, error, lost, replace };
}
