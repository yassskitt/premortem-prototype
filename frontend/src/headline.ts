const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/** "Thursday, April 1, 2027" for an ISO date, the same wherever the browser is. */
export function formatEditionDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "full", timeZone: "UTC" });
}

/** "April 1, 2027" for an ISO date: the edition date without its weekday. */
export function formatEditionDay(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-US", { dateStyle: "long", timeZone: "UTC" });
}

/** 04's instruction, as the headline phase announces it and the phone heads its notes. */
export const OFF_THE_RECORD = "Alone, in silence, write every reason it failed.";

export const WRITING_PROMPT = "Now: what did we do, or not do, that let it fail?";

/**
 * The month of a YYYY-MM-DD date, read from the text itself: parsing it as a Date would put the
 * 1st of a month in the month before for anyone west of UTC.
 */
export function editionMonth(iso: string): string {
  return MONTHS[Number(iso.slice(5, 7)) - 1] ?? "";
}

export function failureHeadline(decisionName: string): string {
  return `${decisionName} fails`;
}

export function headlineLine(editionDate: string): string {
  return `It's ${editionMonth(editionDate)}. It failed. Each of you may hold a piece of why.`;
}

/** 300 as "5:00". */
export function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}
