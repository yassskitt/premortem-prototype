/** The owner's two check-ins after press day: the follow-up edition marks where each fix stands,
 * and go/no-go checks the signs to watch, the fixes going in and the call for the commitment.
 * The message to the room credits the pieces, never who raised them. */

import type { CheckInsProgress, GoNoGoCall } from "./api";
import { COUNT_WORDS, isYours, topItems } from "./debrief";
import type { Debrief, DebriefItem, FixStatus, SignStatus } from "./debriefApi";
import { firstWord, midSentence } from "./roleChecks";
import { shortDay } from "./storyDraft";

export const followUpEditionPage = (id: number) => `/pre-mortems/${id}/follow-up-edition/`;
export const goNoGoPage = (id: number) => `/pre-mortems/${id}/go-no-go/`;

export const FIX_STATUSES: { value: FixStatus; label: string }[] = [
  { value: "not_started", label: "Not started" },
  { value: "under_way", label: "Under way" },
  { value: "done", label: "Done" },
];
export const fixLabel = (status: FixStatus) => FIX_STATUSES.find((s) => s.value === status)?.label ?? "";

export const SIGN_STATUSES: { value: SignStatus; label: string }[] = [
  { value: "yes", label: "Happened" },
  { value: "partly", label: "Partly" },
  { value: "no", label: "Not seen" },
  { value: "early", label: "Too early to tell · edition day" },
];

export const CALLS: { value: GoNoGoCall; label: string; sub: (commit: string) => string }[] = [
  { value: "go", label: "Proceed as modified", sub: (commit) => `Commit ${commit} with the fixes in place` },
  { value: "modify", label: "Modify further", sub: () => "Change the plan again before committing" },
  { value: "pause", label: "Pause", sub: () => "Move the date; the plan needs another look" },
];
export const callLabel = (call: GoNoGoCall) => CALLS.find((c) => c.value === call)?.label ?? "";

/** The fixes to check: the top items that aren't accepted risks. */
export const fixItems = (d: Debrief) => topItems(d).filter((i) => !i.accepted);

/** Who owns a fix as the check-ins show it: "You" for the owner's own. */
export const fixOwner = (d: Debrief, item: DebriefItem) => (isYours(d, item) ? "You" : item.owner_name.trim());

const bare = (text: string) => text.trim().replace(/\.$/, "");

/** "Mark where each of the three stands." */
export function markWhere(count: number): string {
  if (count === 1) return "Mark where the one fix stands. About two minutes.";
  return `Mark where each of the ${COUNT_WORDS[count] ?? count} stands. About two minutes.`;
}

/** The nudge to copy for a fix's owner. */
export function nudge(d: Debrief, item: DebriefItem): string {
  const first = firstWord(item.owner_name);
  const hi = first ? `Hi ${first},` : "Hi,";
  return `${hi} checking on the fix you own from the pre-mortem: ${midSentence(bare(item.fix))}. Anything blocking it? ${shortDay(d.dates.go_no_go)} is our go/no-go.`;
}

/** "The watch list (metering accuracy, no rollback) comes up on Jan 1." */
export function watchListLine(d: Debrief, watch: DebriefItem[]): string {
  const titles = watch.map((w) => midSentence(w.title)).join(", ");
  return `The watch list (${titles}) comes up on ${shortDay(d.dates.go_no_go)}.`;
}

/** A sign as go/no-go asks about it; a watch-list item printed without one is watched by its
 * title. */
export const signText = (item: DebriefItem) => item.sign.trim() || item.title;

/** The Note before the call: signs that showed up and fixes not done; null when neither. */
export function warning(signs: SignStatus[], fixes: FixStatus[]): string | null {
  const hits = signs.filter((s) => s === "yes" || s === "partly").length;
  const open = fixes.filter((f) => f !== "done").length;
  const parts: string[] = [];
  if (hits) parts.push(`${hits} ${hits === 1 ? "sign to watch has" : "signs to watch have"} shown up`);
  if (open) parts.push(`${open} ${open === 1 ? "fix isn’t" : "fixes aren’t"} done`);
  return parts.length ? `${parts.join(" and ")}. Worth weighing before you pick.` : null;
}

/** "December" for an ISO date, the same wherever the browser is. */
const month = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });

function lead(d: Debrief, call: GoNoGoCall): string {
  const commit = shortDay(d.commitment_date);
  const when = `${month(d.press_date)}’s pre-mortem`;
  if (call === "go") {
    return `We’re going ahead with the ${midSentence(d.decision_name)} on ${commit}, as modified. Because of what you raised in ${when}, it goes out with:`;
  }
  if (call === "modify") {
    return `We’re changing the plan again before ${commit}. What you raised in ${when} is why. In place so far:`;
  }
  return `We’re moving the ${commit} date. Signs from ${when} showed up, and the plan needs another look. Done so far:`;
}

/** The message to tell the room: the call, the fixes in place, those still in progress, and the
 * note. */
export function tellTheRoom(d: Debrief, call: GoNoGoCall, fixes: Record<string, FixStatus>, note: string): string {
  const items = fixItems(d);
  const inPlace = items.filter((i) => fixes[i.id] === "done").map((i) => `• ${bare(i.fix)}`);
  const pending = items.filter((i) => fixes[i.id] !== "done").map((i) => `• ${bare(i.fix)} (still in progress)`);
  const lines = [lead(d, call), ...(inPlace.length ? inPlace : ["• None yet"]), ...pending];
  if (note.trim()) lines.push(`Also: ${bare(note)}.`);
  lines.push(`Thank you. We’ll look back on ${shortDay(d.dates.edition_day)}.`);
  return lines.join("\n");
}

/** Which check-in the home points at next: the earlier unsaved one, or null once both are saved. */
export function dueCheckIn(c: CheckInsProgress): "follow-up-edition" | "go-no-go" | null {
  const due = [
    { key: "follow-up-edition" as const, date: c.follow_up_edition, saved: c.follow_up_saved_at },
    { key: "go-no-go" as const, date: c.go_no_go, saved: c.gonogo_saved_at },
  ].filter((e) => e.saved === null);
  due.sort((a, b) => a.date.localeCompare(b.date));
  return due[0]?.key ?? null;
}
