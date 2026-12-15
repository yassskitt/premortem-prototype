import type { ConsoleState } from "../../api";
import { CALLS } from "../../edition";

/** One row per kept item: the item's columns, then the session's, repeated on every row. */
export const CSV_COLUMNS = [
  "group",
  "votes",
  "rank",
  "status",
  "accepted_risk",
  "fix",
  "fix_owner",
  "sign_to_watch",
  "date",
  "plan",
  "success",
  "edition_date",
  "plan_owner",
  "decision",
  "confidence_before",
  "confidence_after",
  "said_everything_average",
] as const;

type Cell = string | number | boolean | null;

/** The printed record as rows: the top items in order, then the watch list. */
export function csvRows(state: ConsoleState): Cell[][] {
  const closing = state.closing;
  const totals = closing?.totals;
  const session: Cell[] = [
    state.printed_at?.slice(0, 10) ?? null,
    state.decision_name,
    state.success,
    state.edition_date,
    closing?.owner_name ?? null,
    closing?.call ? CALLS[closing.call].label : null,
    totals?.confidence?.before ?? null,
    totals?.confidence?.after ?? null,
    totals?.said_everything?.average ?? null,
  ];
  const top = (state.correction?.items ?? []).map((item, index): Cell[] => [
    item.title,
    item.votes,
    index + 1,
    "in_correction",
    item.accepted,
    item.fix,
    item.owner,
    item.sign,
  ]);
  const watch = (state.correction?.watch ?? []).map((item): Cell[] => [
    item.title,
    item.votes,
    item.rank,
    "watch_list",
    false,
    "",
    "",
    item.sign,
  ]);
  return [...top, ...watch].map((row) => [...row, ...session]);
}

/** A cell as RFC 4180 has it. Text a spreadsheet would run as a formula gets a leading '. */
function csvCell(cell: Cell): string {
  if (cell === null) return "";
  let text = String(cell);
  if (typeof cell === "string" && /^[=+\-@]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** The header row, then each row, each line ended with CRLF. */
export function toCsv(rows: Cell[][]): string {
  return [[...CSV_COLUMNS], ...rows].map((row) => row.map(csvCell).join(",") + "\r\n").join("");
}

export function csvFileName(state: ConsoleState): string {
  return `premortem_${state.id}_${state.printed_at?.slice(0, 10) ?? ""}.csv`;
}

/** Hands the browser the record as a CSV file to save. */
export function downloadCsv(state: ConsoleState): void {
  const url = URL.createObjectURL(new Blob([toCsv(csvRows(state))], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = csvFileName(state);
  // In the document while clicked, and the URL kept until the click has been handled, as some
  // browsers need to start the download.
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}
