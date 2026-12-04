import { useCallback, useEffect, useRef, useState } from "react";

import { ApiError } from "./api";

/** How often each surface asks for its state, so an advance shows everywhere within a second. */
export const POLL_MS = 500;

export interface Polled<T> {
  data?: T;
  error?: Error;
  /** Show a fresher state at once, such as the response to an action. */
  replace: (data: T) => void;
}

/**
 * Load now, then again POLL_MS after each answer. Stops after a 4xx, which asking again won't fix.
 * `load` must keep its identity between renders (wrap it in useCallback).
 */
export function usePoll<T>(load: () => Promise<T>): Polled<T> {
  const [data, setData] = useState<T>();
  const [error, setError] = useState<Error>();
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function tick() {
      try {
        const next = await loadRef.current();
        if (stopped) return;
        setData(next);
        setError(undefined);
      } catch (e) {
        if (stopped) return;
        setError(e as Error);
        if (e instanceof ApiError && e.status >= 400 && e.status < 500) return;
      }
      timer = setTimeout(tick, POLL_MS);
    }

    void tick();
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [load]);

  const replace = useCallback((next: T) => setData(next), []);
  return { data, error, replace };
}
