/** The three follow-up messages the owner pastes where the team talks, written from the printed
 * edition: the plan's name, counts, the call, and each top item's title, fix, sign and fix owner.
 * Never who raised an item. */

import type { Debrief, DebriefItem } from "./debriefApi";
import { isYours, topItems, watchItems, weekday } from "./debrief";
import { midSentence } from "./roleChecks";
import { shortDay } from "./storyDraft";

const NUMBER_WORDS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"];
const inWords = (n: number) => NUMBER_WORDS[n] ?? String(n);

/** "Fri Dec 4" for an ISO date, the same wherever the browser is. */
export function weekdayShort(iso: string): string {
  return new Date(`${iso}T00:00:00Z`)
    .toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })
    .replace(",", "");
}

/** The day after an ISO date. */
function nextDay(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() + 1);
  return day.toISOString().slice(0, 10);
}

/** "A", "A and B", "A, B and C" */
function names(list: string[]): string {
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** "yesterday's" on the day after press day, else "Thursday's". */
function whichDay(pressDate: string, today: string): string {
  return today === nextDay(pressDate) ? "yesterday’s" : `${weekday(pressDate)}’s`;
}

export function thankTheRoom(d: Debrief, today: string): string {
  return `Thank you for ${whichDay(d.press_date, today)} pre-mortem on ${midSentence(d.decision_name)}. You brought ${d.shared} pieces, and ${inWords(d.measures.plan_changes)} of them changed the plan. I know some weren’t easy to say about my own plan. I’m glad you did.`;
}

const DECISIONS = {
  proceed: "we’re going ahead as planned, with these fixes",
  modify: "we’re changing the plan before committing",
  reconsider: "we’re stepping back to rethink the plan",
};

function decisionLine(d: Debrief, item: DebriefItem): string {
  const fix = item.accepted ? `accepted risk: ${item.fix}` : item.fix;
  const owner = isYours(d, item) ? "me" : item.owner_name;
  return `${item.rank}. ${item.title} → ${fix} (${owner})`;
}

export function shareTheDecision(d: Debrief): string {
  const call = d.call ? DECISIONS[d.call] : "no call made yet";
  const lines = [`Decision: ${call}.`, ...topItems(d).map((item) => decisionLine(d, item))];
  const watching = watchItems(d).map((w) => w.sign || w.title);
  if (watching.length > 0) lines.push(`Watching: ${watching.join("; ")}.`);
  return lines.join("\n");
}

/** Each fix owner other than the owner, in edition order, with their own items. An accepted risk
 * has no fix to hand off. */
export function handOffs(d: Debrief): { owner: string; items: DebriefItem[] }[] {
  const byOwner = new Map<string, { owner: string; items: DebriefItem[] }>();
  for (const item of topItems(d)) {
    if (item.accepted || isYours(d, item)) continue;
    const key = item.owner_name.trim().toLowerCase();
    const entry = byOwner.get(key) ?? { owner: item.owner_name.trim(), items: [] };
    entry.items.push(item);
    byOwner.set(key, entry);
  }
  return [...byOwner.values()];
}

export const handOffTo = (d: Debrief) => `To: ${names(handOffs(d).map((h) => h.owner))} (fix owners)`;

export function handOffTheFixes(d: Debrief): string {
  const paragraphs = handOffs(d).map(
    ({ owner, items }) =>
      `${owner}: ${items.map((i) => `${i.title} → ${i.fix}. Watch for: ${i.sign}.`).join(" ")}`,
  );
  return [
    "You own one of the fixes from the pre-mortem. Yours, and the signs to watch we agreed:",
    ...paragraphs,
    `I’ll check in on ${shortDay(d.dates.follow_up_edition)} to see where these are.`,
  ].join("\n\n");
}
