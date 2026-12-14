import { BEFORE_WE_START } from "./02-before-we-start";
import { THE_HEADLINE } from "./03-the-headline";
import { OFF_THE_RECORD_PHASE } from "./04-off-the-record";
import { ON_THE_RECORD } from "./05-on-the-record";
import { PUTTING_IT_TOGETHER } from "./06b-putting-it-together";
import { CHOOSING_THE_LEAD } from "./07-choosing-the-lead";
import { THE_CORRECTION } from "./08-the-correction";
import { CORRECTED_EDITION } from "./10-corrected-edition";
import type { PhaseViews } from "./types";

/** What each phase shows on the console, the phones and the shared screen, by phase code. A phase
 * with no entry is still drawn by the surface's own component. */
export const PHASE_VIEWS: Record<string, PhaseViews | undefined> = {
  "02": BEFORE_WE_START,
  "03": THE_HEADLINE,
  "04": OFF_THE_RECORD_PHASE,
  "05": ON_THE_RECORD,
  "06b": PUTTING_IT_TOGETHER,
  "07": CHOOSING_THE_LEAD,
  "08": THE_CORRECTION,
  "10": CORRECTED_EDITION,
};

/** The part of the state a phone's or the screen's phase view draws, by phase code. */
const DRAWS_ON = { "07": "vote", "08": "correction", "10": "closing" } as const;

/** Whether the phone or the screen has what the phase's view draws; without it, they show the
 * phase's name instead. */
export function hasPhaseData(state: Record<(typeof DRAWS_ON)[keyof typeof DRAWS_ON], unknown>, code: string): boolean {
  const key = DRAWS_ON[code as keyof typeof DRAWS_ON];
  return key === undefined || state[key] !== null;
}
