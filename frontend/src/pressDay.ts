/** Press day as the owner and the facilitator agree it: the time range, the room's message, the
 * calendar file and the checks S1-S3. The server applies S1-S3 again when it saves, and its answer
 * wins; these only show the state live. */

import type { Practice } from "./api";
import { midSentence } from "./roleChecks";
import { daysBetween, shortDay, subtractDays, type Level } from "./storyDraft";

export const LENGTHS = [
  { minutes: 45, sub: "Tight" },
  { minutes: 60, sub: "Recommended" },
  { minutes: 75, sub: "Room for top 5" },
  { minutes: 90, sub: "Room to breathe" },
];
export const LEAD_DAYS = 14;
export const MIN_REASON = 3;

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** "Thu, Dec 3" */
export function weekdayDay(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return `${WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${shortDay(iso)}`;
}

/** "December" */
export function monthOf(iso: string): string {
  const [y, m] = iso.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString("en-US", { month: "long", timeZone: "UTC" });
}

/** "10:00–11:00am", with am/pm once when both ends share it: "11:30am–12:30pm" when they don't. */
export function timeRange(start: string, minutes: number): string {
  const [h, m] = start.split(":").map(Number) as [number, number];
  const endAt = (h * 60 + m + minutes) % (24 * 60);
  const clock = (at: number) => `${Math.floor(at / 60) % 12 || 12}:${String(at % 60).padStart(2, "0")}`;
  const half = (at: number) => (at < 12 * 60 ? "am" : "pm");
  const from = h * 60 + m;
  const first = half(from) === half(endAt) ? clock(from) : `${clock(from)}${half(from)}`;
  return `${first}–${clock(endAt)}${half(endAt)}`;
}

/** Whole minutes from `now` to a press day's start, in the browser's own time zone; negative once
 * it has started. */
export function minutesToStart(date: string, start: string, now: Date): number {
  const [y, mo, d] = date.split("-").map(Number) as [number, number, number];
  const [h, mi] = start.split(":").map(Number) as [number, number];
  return Math.ceil((new Date(y, mo - 1, d, h, mi).getTime() - now.getTime()) / 60_000);
}

/** "9:34am", a moment's time on the browser's clock. */
export function clockTime(at: Date): string {
  const h = at.getHours();
  return `${h % 12 || 12}:${String(at.getMinutes()).padStart(2, "0")}${h < 12 ? "am" : "pm"}`;
}

/** Copy for the room: what it is, when, who facilitates, and what to bring. */
export function roomMessage(p: {
  name: string;
  date: string;
  start: string;
  minutes: number;
  facilitator: string;
  edition: string;
  commit: string;
}): string {
  const plan = midSentence(p.name);
  return [
    `Pre-mortem: ${plan}`,
    `${weekdayDay(p.date)}, ${timeRange(p.start, p.minutes)} (${p.minutes} min) · ${p.facilitator} is facilitating`,
    `We’ll imagine it’s ${monthOf(p.edition)} and the ${plan} failed, then put the pieces together before we commit on ${shortDay(p.commit)}. Bring your phone. No account or prep needed.`,
  ].join("\n");
}

/** A calendar file for press day, at the time as typed with no time zone (a floating time). */
export function icsFile(p: { name: string; date: string; start: string; minutes: number; description: string }): string {
  const escape = (text: string) => text.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const stamp = `${p.date.replaceAll("-", "")}T${p.start.replace(":", "")}00`;
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Pre-Mortem//Press day//EN",
    "BEGIN:VEVENT",
    `UID:press-day-${stamp}@pre-mortem`,
    `DTSTAMP:${stamp}`,
    `DTSTART:${stamp}`,
    `DURATION:PT${p.minutes}M`,
    `SUMMARY:${escape(`Pre-mortem: ${midSentence(p.name)}`)}`,
    `DESCRIPTION:${escape(p.description)}`,
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

/** What follows press day: follow-ups the day after, a follow-up edition two weeks on, go/no-go two
 * weeks before the commitment, and the edition day. */
export function nextEditions(date: string, commit: string, edition: string): string {
  const after = (n: number) => shortDay(subtractDays(date, -n));
  return `Set from press day: follow-ups by ${after(1)}, a follow-up edition on ${after(14)}, go/no-go on ${shortDay(subtractDays(commit, LEAD_DAYS))}, and edition day on ${shortDay(edition)}.`;
}

export interface ScheduleCheck {
  id: "S1" | "S2" | "S3" | "F2";
  level: Level;
  title: string;
  hint: string;
  /** For S2 and S3, the reason a Hold is acknowledged with. */
  reason?: "gap" | "length";
}

export interface ScheduleDraft {
  date: string;
  minutes: number;
  /** The reasons acknowledged, or null while they aren't. */
  acked: { gap: string | null; length: string | null };
}

function s1(draft: ScheduleDraft, commit: string, now: string): ScheduleCheck {
  if (draft.date === "") return { id: "S1", level: "wait", title: "Pick a date", hint: "" };
  if (draft.date < now) return { id: "S1", level: "needed", title: "Press day is in the past", hint: "Pick a day from today." };
  if (draft.date >= commit) {
    return {
      id: "S1",
      level: "needed",
      title: "Press day is after you commit",
      hint: `After ${shortDay(commit)} it can’t change the decision.`,
    };
  }
  return { id: "S1", level: "clear", title: "Before the commitment date", hint: "" };
}

function s2(draft: ScheduleDraft, commit: string): ScheduleCheck {
  if (draft.date === "" || draft.date >= commit) return { id: "S2", level: "wait", title: "Time for fixes to land", hint: "" };
  const gap = daysBetween(draft.date, commit);
  if (gap >= LEAD_DAYS) {
    return { id: "S2", level: "clear", title: "Time for fixes to land", hint: `${gap} days before ${shortDay(commit)}.` };
  }
  const reason = draft.acked.gap;
  return {
    id: "S2",
    reason: "gap",
    level: reason === null ? "hold" : "acked",
    title: `Only ${gap} days before commitment`,
    hint: reason === null ? "Fixes may not happen in time." : `Your reason: ${reason}`,
  };
}

function s3(draft: ScheduleDraft, n: number, budget: number): ScheduleCheck {
  if (draft.minutes >= budget) {
    return { id: "S3", level: "clear", title: "Slot fits the budget", hint: `${draft.minutes} min booked, ${budget} needed.` };
  }
  const reason = draft.acked.length;
  return {
    id: "S3",
    reason: "length",
    level: reason === null ? "hold" : "acked",
    title: `${draft.minutes} min is short for ${n} people`,
    hint: reason === null ? `Budget is ${budget}. The correction gets squeezed first.` : `Your reason: ${reason}`,
  };
}

function f2(practice: Practice): ScheduleCheck {
  if (practice === "done") return { id: "F2", level: "clear", title: "Facilitator practice done", hint: "" };
  return { id: "F2", level: "note", title: "Facilitator skipped practice", hint: "Nothing is held up." };
}

/** S1-S3 for the date and length as picked, then F2 for the facilitator's practice. */
export function scheduleChecks(
  draft: ScheduleDraft,
  p: { commit: string; now: string; n: number; budget: number; practice: Practice },
): ScheduleCheck[] {
  return [s1(draft, p.commit, p.now), s2(draft, p.commit), s3(draft, p.n, p.budget), f2(p.practice)];
}

/** Whether "Lock press day" is open: a date picked, nothing Needed and every Hold acknowledged. */
export function canLock(checks: ScheduleCheck[]): boolean {
  return !checks.some((c) => c.level === "needed" || c.level === "hold" || (c.id === "S1" && c.level === "wait"));
}
