import { BEFORE_WE_START } from "./02-before-we-start";
import { THE_HEADLINE } from "./03-the-headline";
import { OFF_THE_RECORD_PHASE } from "./04-off-the-record";
import { ON_THE_RECORD } from "./05-on-the-record";
import type { PhaseViews } from "./types";

/** What each phase shows on the console, the phones and the shared screen, by phase code. A phase
 * with no entry is still drawn by the surface's own component. */
export const PHASE_VIEWS: Record<string, PhaseViews | undefined> = {
  "02": BEFORE_WE_START,
  "03": THE_HEADLINE,
  "04": OFF_THE_RECORD_PHASE,
  "05": ON_THE_RECORD,
};
