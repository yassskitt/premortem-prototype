/** Edition day as words: the answers for each sign, the people behind the pieces that came true,
 * the notes to copy for them, the line for the team update and the record of the day. Names
 * come only from who raised each top item, which only the owner's debrief carries. */

import { type CalendarEvent, calendar, COUNT_WORDS, topItems } from "./debrief";
import type { Debrief, DebriefItem, EditionDay, SignStatus } from "./debriefApi";
import { monthOf } from "./pressDay";
import { firstWord, midSentence } from "./roleChecks";
import { shortDate, shortDay } from "./storyDraft";

export const editionDayPage = (id: number) => `/pre-mortems/${id}/edition-day/`;

export const EDITION_STATUSES: { value: SignStatus; label: string }[] = [
  { value: "yes", label: "It happened" },
  { value: "partly", label: "Partly" },
  { value: "no", label: "Not seen" },
  { value: "early", label: "Too early" },
];

export const cameTrue = (status: SignStatus | undefined) => status === "yes" || status === "partly";

export const LINE_MAX = 280;
export const SUMMARY_MAX = 1000;
export const UNPREDICTED_MAX = 10;

/** A sign as edition day asks about it; an item printed without one is watched by its title. */
export const signOf = (item: DebriefItem) => item.sign.trim() || item.title;

/** "Thursday, April 1, 2027" */
export function fullDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

const signs = (n: number) => `${n} ${n === 1 ? "sign" : "signs"}`;

/** "In December the room set 7 signs to watch. Mark which showed up. …" */
export function roomSet(d: Debrief): string {
  return `In ${monthOf(d.press_date)} the room set ${signs(d.items.length)} to watch. Mark which showed up. About 3 minutes. At the end you'll see who raised each one, with notes to copy.`;
}

/** "3 signs still unanswered. You can come back to them." */
export const unanswered = (n: number) => `${signs(n)} still unanswered. You can come back to them.`;

export interface Counts {
  yes: number;
  partly: number;
  no: number;
  early: number;
  open: number;
}

/** How many signs got each answer; `open` counts those not answered at all. */
export function counts(d: Debrief, answers: Record<string, SignStatus>): Counts {
  const count = (s: SignStatus) => d.items.filter((i) => answers[i.id] === s).length;
  return {
    yes: count("yes"),
    partly: count("partly"),
    no: count("no"),
    early: count("early"),
    open: d.items.filter((i) => !answers[i.id]).length,
  };
}

export type Person = EditionDay["people"][number];

/** The people behind the top items marked as come true, as the page shows them before saving;
 * the saved answer comes from the server in the same shape. */
export function peopleOf(d: Debrief, answers: Record<string, SignStatus>): Person[] {
  const people = new Map<number, Person>();
  for (const item of d.items) {
    if (!cameTrue(answers[item.id])) continue;
    for (const p of item.raised_by) {
      const had = people.get(p.id) ?? { id: p.id, name: p.name, items: [] };
      had.items.push(item.id);
      people.set(p.id, had);
    }
  }
  return [...people.values()];
}

const itemOf = (d: Debrief, id: number) => d.items.find((i) => i.id === id)!;
const bare = (text: string) => text.trim().replace(/\.$/, "");
const sentence = (text: string) => (text.trim() ? `${bare(text)}.` : "");

export interface Acts {
  thank: boolean;
  ask: boolean;
  credit: boolean;
}

export const DEFAULT_ACTS: Acts = { thank: true, ask: false, credit: false };

export const ACTS: { key: keyof Acts; label: string }[] = [
  { key: "thank", label: "Thank them" },
  { key: "ask", label: "Ask what they’d do now" },
  { key: "credit", label: "Credit in update" },
];

/** The note to copy for someone whose pieces came true: each piece, how it went and what the
 * owner saw, then the lines their follow-up actions add. */
export function draftNote(d: Debrief, saved: EditionDay, person: Person, acts: Acts): string {
  const month = monthOf(d.press_date);
  const pieces = person.items.map((id) => {
    const item = itemOf(d, id);
    const answer = saved.signs[id];
    const how = answer?.status === "partly" ? "It partly happened." : "It happened.";
    return [`in ${month}'s pre-mortem you raised the risk: "${bare(item.title)}".`, how, sentence(answer?.note ?? "")]
      .filter(Boolean)
      .join(" ");
  });
  const lines = [`Hi ${firstWord(person.name)}, ${pieces.join(" Also, ")}`];
  if (acts.thank) lines.push("Thank you for saying it early.");
  if (acts.ask) lines.push("What would you watch for next time?");
  if (acts.credit) lines.push("I'd like to credit you in the team update. OK?");
  return lines.join("\n\n");
}

const listed = (words: string[]) =>
  words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;

/** The thank-you for the team update, naming only the people marked to credit. */
export function teamUpdate(d: Debrief, saved: EditionDay, credited: Person[]): string {
  const month = monthOf(d.press_date);
  const ids = [...new Set(saved.people.flatMap((p) => p.items))];
  const pieces = listed(d.items.filter((i) => ids.includes(i.id)).map((i) => midSentence(bare(i.title))));
  const who = credited.length ? `${listed(credited.map((p) => firstWord(p.name)))} raised` : "the room raised";
  return `A thank-you from the ${midSentence(d.decision_name)}: in ${month}’s pre-mortem, ${who} pieces that showed up, including ${pieces}. Because they were said early, we could act on them. Keep raising these.`;
}

/** Top items whose signs haven't come true, with who raised them. */
export const notShownUp = (d: Debrief, answers: Record<string, SignStatus>) =>
  topItems(d).filter((i) => !cameTrue(answers[i.id]) && i.raised_by.length > 0);

/** "Sam and Lee flagged date held over pilot evidence." */
export const flagged = (item: DebriefItem) =>
  `${listed(item.raised_by.map((p) => firstWord(p.name)))} flagged ${midSentence(bare(item.title))}.`;

/** The thanks for those whose piece hasn't shown up (yet). */
export function thanksAnyway(d: Debrief, item: DebriefItem): string {
  const names = listed([...new Set(item.raised_by.map((p) => firstWord(p.name)))]);
  return `Hi ${names}, in ${monthOf(d.press_date)}'s pre-mortem you raised the risk: "${bare(item.title)}". It hasn't shown up so far, and saying it early still counted. Thank you.`;
}

/** "Five people raised pieces that came true, at least partly. …" */
export function cameTrueLine(n: number): string {
  const word = COUNT_WORDS[n] ?? String(n);
  const who = n === 1 ? "One person raised a piece" : `${word.charAt(0).toUpperCase()}${word.slice(1)} people raised pieces`;
  return `${who} that came true, at least partly. Pick how to follow up with each. Nothing is sent; copy each note.`;
}

export const STATUS_WORDS: Record<SignStatus, string> = {
  yes: "Happened",
  partly: "Partly",
  no: "Not seen",
  early: "Too early",
};

/** The dated list of signs and how each went, for the project record. */
export function projectRecord(d: Debrief, saved: EditionDay): string {
  const lines = [`Pre-mortem edition day · ${shortDate(d.dates.edition_day)}`];
  for (const item of d.items) {
    const answer = saved.signs[item.id];
    const how = answer ? STATUS_WORDS[answer.status] : "Still open";
    const note = answer?.note ? ` · ${answer.note}` : "";
    lines.push(`${item.watch ? "Watching" : item.rank} · ${signOf(item)}: ${how}${note}`);
  }
  for (const problem of saved.unpredicted) lines.push(`Unpredicted: ${problem}`);
  if (saved.summary) lines.push(`Summary: ${saved.summary}`);
  return lines.join("\n");
}

/** A calendar file reminding the owner of edition day a week from `today`. */
export function reminderFile(d: Debrief, id: number, url: string, today: string, now: Date): string {
  const next = new Date(`${today}T00:00:00Z`);
  next.setUTCDate(next.getUTCDate() + 7);
  const event: CalendarEvent = {
    uid: `pre-mortem-${id}-edition-day-reminder@pre-mortem`,
    date: next.toISOString().slice(0, 10),
    summary: `Edition day: ${midSentence(d.decision_name)}`,
    description: `Edition day: ${url}`,
    url,
  };
  return calendar([event], now);
}

/** "Closed Apr 1" */
export const closedOn = (day: string) => `Closed ${shortDay(day)}`;
