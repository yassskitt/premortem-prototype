/** The owner's debrief as words: each measure's reading, the question to send, the next
 * editions and their calendar file. */

import type { Debrief, DebriefItem } from "./debriefApi";
import { CALLS } from "./edition";
import { shiftPoints } from "./phases/10-corrected-edition/Record";
import { firstWord, midSentence } from "./roleChecks";

export interface Measure {
  name: string;
  value: string;
  context: string;
  /** ✓ when it reads well, a Note when it is worth a look. */
  good: boolean;
  read: string;
}

export const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

function offTheRecord(n: number): Measure {
  return {
    name: "Stayed off the record",
    value: plural(n, "note", "notes"),
    context: "written privately, never shared · count only",
    good: n === 0,
    read: n > 0 ? "Some pieces didn’t make it into the room. Worth inviting them another way." : "Every note written made it into the room.",
  };
}

function confidenceShift(shift: number): Measure {
  return {
    name: "Confidence shift",
    value: shiftPoints(shift),
    context: "room total, before → after",
    good: shift < 0,
    read:
      shift < 0
        ? "The room took the headline seriously and came away less sure."
        : "The room came away no less sure. Worth asking whether the risks landed.",
  };
}

function promptLift(n: number): Measure {
  return {
    name: "Prompt lift",
    value: `+${plural(n, "reason", "reasons")}`,
    context: "after “what did we do?”",
    good: n > 0,
    read: n > 0 ? "The prompt opened up reasons about the team’s own choices." : "No reasons came after the prompt.",
  };
}

function newPieces({ raised, of }: { raised: number; of: number }): Measure {
  const everyone = raised === of;
  return {
    name: "New pieces",
    value: `${raised} of ${of}`,
    context: "raised something you hadn’t",
    good: everyone,
    read: everyone ? "Everyone added something beyond your own view." : "Not everyone added something beyond your own view.",
  };
}

function decisionMovement(d: Debrief): Measure {
  const changes = d.measures.plan_changes;
  return {
    name: "Decision movement",
    value: `${d.call ? CALLS[d.call].label : "No call"} + ${plural(changes, "plan change", "plan changes")}`,
    context: "did the plan change?",
    good: changes > 0,
    read: changes > 0 ? "The fixes change the plan, not just monitor it." : "No fix changes the plan; each risk is accepted or watched.",
  };
}

/** How freely the room disagreed: each measure the record holds, comparing counts inside this one
 * session. One whose total is hidden or wasn't kept is left out. */
export function measures(d: Debrief): Measure[] {
  const shift = d.totals.confidence?.shift ?? null;
  const { after_prompt: afterPrompt, new_voices: newVoices } = d.measures;
  return [
    offTheRecord(d.off_the_record),
    shift === null ? null : confidenceShift(shift),
    afterPrompt === null ? null : promptLift(afterPrompt),
    newVoices === null ? null : newPieces(newVoices),
    decisionMovement(d),
  ].filter((m): m is Measure => m !== null);
}

/** The top items, the lead first; the watch list comes after them. */
export const topItems = (d: Debrief) => d.items.filter((i) => !i.watch);
export const watchItems = (d: Debrief) => d.items.filter((i) => i.watch);

/** A fix the owner owns: assigned by the name they joined press day with, in any case. */
export function isYours(d: Debrief, item: DebriefItem): boolean {
  return item.owner_name.trim().toLowerCase() === d.owner_name.trim().toLowerCase();
}

/** The "You own" figure: the lead, the lead and how many more, or how many items. */
export function youOwn(d: Debrief): string {
  const owned = topItems(d).filter((i) => isYours(d, i));
  const lead = owned.some((i) => i.rank === 1);
  if (lead) return owned.length === 1 ? "The lead" : `The lead + ${owned.length - 1}`;
  return owned.length === 0 ? "None" : plural(owned.length, "item", "items");
}

export const COUNT_WORDS = ["", "one", "two", "three", "four", "five"];

/** "The correction · the lead and two more" */
export function correctionTitle(d: Debrief): string {
  const more = topItems(d).length - 1;
  return more > 0 ? `The correction · the lead and ${COUNT_WORDS[more] ?? more} more` : "The correction · the lead";
}

/** "Thursday" for an ISO date, the same wherever the browser is. */
export function weekday(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { weekday: "long", timeZone: "UTC" });
}

/** The optional question to send everyone who was there. */
export function openQuestion(d: Debrief): string {
  return `Thanks for ${weekday(d.press_date)}'s pre-mortem. If there's anything you didn't get to say about the ${midSentence(d.decision_name)}, reply to me directly. Anything goes.`;
}

export const ownerFirst = (d: Debrief) => firstWord(d.owner_name);

/** The four next editions, in date order, each with its label. */
export function nextEditions(d: Debrief): { key: string; date: string; label: string }[] {
  return [
    { key: "follow-ups", date: d.dates.follow_ups, label: "Send follow-ups" },
    { key: "follow-up-edition", date: d.dates.follow_up_edition, label: "Follow-up edition · fixes started?" },
    { key: "go-no-go", date: d.dates.go_no_go, label: "Go/no-go" },
    { key: "edition-day", date: d.dates.edition_day, label: "Edition day" },
  ];
}

const compact = (iso: string) => iso.replaceAll("-", "");

/** "20261215T051200Z" */
const utcStamp = (moment: Date) => `${moment.toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;

/** The day after an ISO date, as an all-day event ends. */
function dayAfter(iso: string): string {
  const next = new Date(`${iso}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 1);
  return next.toISOString().slice(0, 10);
}

/** An all-day event in a calendar file. `uid` stays the same across downloads, so a calendar
 * updates the event rather than adding a copy. */
export interface CalendarEvent {
  uid: string;
  date: string;
  summary: string;
  description: string;
  url: string;
}

/** One calendar file holding `events`. */
export function calendar(events: CalendarEvent[], now: Date): string {
  const escape = (text: string) => text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const lines = events.flatMap((e) => [
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${utcStamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(e.date)}`,
    `DTEND;VALUE=DATE:${compact(dayAfter(e.date))}`,
    `SUMMARY:${escape(e.summary)}`,
    `DESCRIPTION:${escape(e.description)}`,
    `URL:${e.url}`,
    "END:VEVENT",
  ]);
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Pre-Mortem//Next editions//EN", ...lines, "END:VCALENDAR", ""].join(
    "\r\n",
  );
}

/** One calendar file with the next editions as all-day events, each linking back to the page at
 * `url`: all four from the debrief, or those from `from` on. `id` keeps each event's UID the same
 * across downloads and pages, so a calendar updates them rather than adding copies. */
export function calendarFile(
  d: Debrief,
  id: number,
  url: string,
  now: Date,
  { from = "follow-ups", page = "Your debrief" }: { from?: string; page?: string } = {},
): string {
  const plan = midSentence(d.decision_name);
  const editions = nextEditions(d);
  const events = editions.slice(editions.findIndex((e) => e.key === from)).map((e) => ({
    uid: `pre-mortem-${id}-${e.key}@pre-mortem`,
    date: e.date,
    summary: `${e.label}: ${plan}`,
    description: `${page}: ${url}`,
    url,
  }));
  return calendar(events, now);
}
