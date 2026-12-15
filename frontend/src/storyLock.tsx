import type { ReactNode } from "react";

import type { PreMortem } from "./api";

export const STORY_LOCKED = "Press day has started; the story is locked.";

/** Once a press day is opened from the pre-mortem, its story and prep are read-only. */
export const storyLocked = (preMortem: PreMortem) => preMortem.press_day !== null;

/** The page's form as it was, every control disabled, under a line saying why; as it is when not
 * `locked`. */
export function ReadOnly({ locked, children }: { locked: boolean; children: ReactNode }) {
  if (!locked) return children;
  return (
    <>
      <p role="status" className="story-locked">
        {STORY_LOCKED}
      </p>
      <fieldset disabled className="read-only">
        {children}
      </fieldset>
    </>
  );
}
