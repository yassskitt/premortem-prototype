import { useEffect, useState } from "react";

const TICK_MS = 30_000;

/** The browser's clock, read again every 30 seconds, so a page left open crosses a time it waits on. */
export function useClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);
  return now;
}
