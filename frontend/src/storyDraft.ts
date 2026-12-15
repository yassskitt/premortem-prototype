/** The owner's story draft: its fields, the checks D0–D7 that gate saving it, and where the browser keeps it. */

export type Status = "exploring" | "drafted" | "approved" | "committed";

export interface Draft {
  name: string;
  stmt: string;
  success: string;
  commit: string;
  horizon: string;
  status: Status | null;
  reason: string;
  acked: boolean;
}

export const EMPTY_DRAFT: Draft = {
  name: "",
  stmt: "",
  success: "",
  commit: "",
  horizon: "",
  status: null,
  reason: "",
  acked: false,
};

export const NAME_MAX = 40;
export const STMT_MAX = 300;
export const SUCCESS_MAX = 500;
export const REASON_MAX = 500;

/** "—" is a check that can't be judged until another field is filled. */
export type Level = "needed" | "hold" | "acked" | "note" | "clear" | "wait";

export interface Check {
  id: string;
  level: Level;
  title: string;
  hint: string;
}

export const DRAFT_KEY = "premortem.story-draft";
const STATUSES: readonly string[] = [
  "exploring",
  "drafted",
  "approved",
  "committed",
];
const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** The day a moment falls on in the browser's own time zone, as YYYY-MM-DD. */
function localIso(moment: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${moment.getFullYear()}-${pad(moment.getMonth() + 1)}-${pad(moment.getDate())}`;
}

/** Today as YYYY-MM-DD in the browser's own time zone: the one place the story reads the clock. */
export function today(): string {
  return localIso(new Date());
}

/** The day a timestamp (as the API sends it) falls on in the browser's own time zone. */
export function localDay(timestamp: string): string {
  return localIso(new Date(timestamp));
}

function utc(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d);
}

/** Whole days from one ISO date to another. */
export function daysBetween(from: string, to: string): number {
  return Math.round((utc(to) - utc(from)) / 86_400_000);
}

/** The same day n months on, or the month's last day when it has no such day (Nov 30 + 3 → Feb 28). */
export function addMonths(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number) as [number, number, number];
  const month = m - 1 + n;
  const lastDay = new Date(Date.UTC(y, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(y, month, Math.min(d, lastDay)))
    .toISOString()
    .slice(0, 10);
}

/** The day n days before. */
export function subtractDays(iso: string, n: number): string {
  return new Date(utc(iso) - n * 86_400_000).toISOString().slice(0, 10);
}

function format(iso: string, options: Intl.DateTimeFormatOptions): string {
  return new Date(utc(iso)).toLocaleDateString("en-US", {
    ...options,
    timeZone: "UTC",
  });
}

/** "Apr 1" */
export const shortDay = (iso: string) =>
  format(iso, { month: "short", day: "numeric" });
/** "Jul 30, 2027" */
export const shortDate = (iso: string) =>
  format(iso, { month: "short", day: "numeric", year: "numeric" });
/** "April 1" */
export const longDay = (iso: string) =>
  format(iso, { month: "long", day: "numeric" });

/** The sentence as a rollout: "Roll out " and the sentence, first letter lowercased, cut to the sentence's limit. */
export function rollOut(stmt: string): string {
  const text = stmt.trim();
  if (/^roll out\b/i.test(text)) return stmt;
  return `Roll out ${text.charAt(0).toLowerCase()}${text.slice(1)}`.slice(0, STMT_MAX);
}

/** The sentence as the headline prints it: with one full stop at the end. */
export function withFullStop(stmt: string): string {
  return `${stmt.trim().replace(/\.+$/, "")}.`;
}

export const commitPassed = (draft: Draft, now: string) =>
  draft.commit !== "" && draft.commit <= now;
export const datesOutOfOrder = (draft: Draft) =>
  draft.commit !== "" && draft.horizon !== "" && draft.horizon <= draft.commit;
export const canAcknowledge = (reason: string) => reason.trim().length >= 3;

/** D0–D7 for a draft, as of the date given. */
export function checks(draft: Draft, now: string): Check[] {
  const name = draft.name.trim();
  const stmt = draft.stmt.trim();
  const success = draft.success.trim();
  const { commit, horizon } = draft;
  const commitOk = commit !== "" && commit > now;
  const toCommit = commitOk ? daysBetween(now, commit) : 0;
  const committed = draft.status === "committed";

  return [
    name
      ? { id: "D0", level: "clear", title: "Name fits the headline", hint: "" }
      : {
          id: "D0",
          level: "needed",
          title: "No name",
          hint: "What does your team call it?",
        },
    stmt
      ? { id: "D1", level: "clear", title: "Decision stated", hint: "" }
      : {
          id: "D1",
          level: "needed",
          title: "No decision sentence",
          hint: "Say what you’re deciding in one sentence.",
        },
    success
      ? { id: "D2", level: "clear", title: "What success looks like", hint: "" }
      : {
          id: "D2",
          level: "needed",
          title: "What success looks like",
          hint: "Needed to call it a failure.",
        },
    horizon
      ? { id: "D3", level: "clear", title: "Edition date set", hint: "" }
      : {
          id: "D3",
          level: "needed",
          title: "No edition date",
          hint: "The headline needs a date.",
        },
    commitOk
      ? { id: "D4", level: "clear", title: "Commitment date ahead", hint: "" }
      : {
          id: "D4",
          level: "needed",
          title: commit ? "Commitment date has passed" : "No commitment date",
          hint: "Set when it becomes hard to undo.",
        },
    !(horizon && commit)
      ? {
          id: "D5",
          level: "wait",
          title: "Edition after commitment",
          hint: "Needs both dates.",
        }
      : horizon > commit
        ? {
            id: "D5",
            level: "clear",
            title: "Edition after commitment",
            hint: "",
          }
        : {
            id: "D5",
            level: "needed",
            title: "Edition date is before commitment",
            hint: "It can’t fail before you commit.",
          },
    !committed
      ? { id: "D6", level: "clear", title: "Not committed yet", hint: "" }
      : draft.acked
        ? {
            id: "D6",
            level: "acked",
            title: "Already committed",
            hint: `Your reason: ${draft.reason.trim()}`,
          }
        : {
            id: "D6",
            level: "hold",
            title: "Already committed",
            hint: "People defend announced decisions.",
          },
    !commitOk
      ? {
          id: "D7",
          level: "wait",
          title: "Time to act",
          hint: "Needs a commitment date.",
        }
      : toCommit < 14
        ? {
            id: "D7",
            level: "note",
            title: `Commitment in ${toCommit} days`,
            hint: "Tight. Schedule this week.",
          }
        : {
            id: "D7",
            level: "clear",
            title: `${toCommit} days to act`,
            hint: "",
          },
  ];
}

/** Rows that no longer stand in the way: clear, acknowledged or a note. */
export function passedCount(rows: Check[]): number {
  return rows.filter(
    (r) => r.level === "clear" || r.level === "acked" || r.level === "note",
  ).length;
}

/** What still stands between the owner and saving, as the gate under Save says it; null when nothing does. */
export function gateText(rows: Check[]): string | null {
  const needed = rows.filter((r) => r.level === "needed").length;
  const holds = rows.filter((r) => r.level === "hold").length;
  if (needed === 0 && holds === 0) return null;
  const parts: string[] = [];
  if (needed)
    parts.push(
      `Add ${needed} ${needed === 1 ? "needed item" : "needed items"}`,
    );
  if (holds)
    parts.push(
      `${needed ? "acknowledge" : "Acknowledge"} ${holds} ${holds === 1 ? "hold" : "holds"}`,
    );
  return `${parts.join(" and ")} to continue.`;
}

function isDraft(value: unknown): value is Draft {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const text = (key: string, max: number) =>
    typeof v[key] === "string" && (v[key] as string).length <= max;
  const date = (key: string) =>
    typeof v[key] === "string" && (v[key] === "" || ISO.test(v[key] as string));
  return (
    text("name", NAME_MAX) &&
    text("stmt", STMT_MAX) &&
    text("success", SUCCESS_MAX) &&
    text("reason", REASON_MAX) &&
    date("commit") &&
    date("horizon") &&
    (v.status === null || STATUSES.includes(v.status as string)) &&
    typeof v.acked === "boolean"
  );
}

/** The draft this browser kept, or an empty one when there is none or it isn't a draft's shape. */
export function loadDraft(): Draft {
  try {
    const stored: unknown = JSON.parse(
      window.localStorage.getItem(DRAFT_KEY) ?? "null",
    );
    return isDraft(stored) ? stored : EMPTY_DRAFT;
  } catch {
    return EMPTY_DRAFT;
  }
}

export function saveDraft(draft: Draft): void {
  try {
    window.localStorage.setItem(DRAFT_KEY, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the draft still lives in the page until it's closed.
  }
}

export function clearDraft(): void {
  try {
    window.localStorage.removeItem(DRAFT_KEY);
  } catch {
    // Storage blocked: nothing was kept to clear.
  }
}

/** Whether the draft can be saved: nothing Needed and no Hold left unacknowledged. */
export function isReady(draft: Draft, now: string): boolean {
  return gateText(checks(draft, now)) === null;
}
