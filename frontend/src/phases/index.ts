import { ON_THE_RECORD } from "./05-on-the-record";
import type { PhaseViews } from "./types";

/** What each phase shows on the console, the phones and the shared screen, by phase code. A phase
 * with no entry is still drawn by the surface's own component. */
export const PHASE_VIEWS: Record<string, PhaseViews | undefined> = {
  "05": ON_THE_RECORD,
};
