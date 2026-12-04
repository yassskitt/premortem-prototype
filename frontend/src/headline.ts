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

/** The prompt about "we" appears once this much writing time is left. */
export const PROMPT_AT_SECONDS_LEFT = 150;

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
