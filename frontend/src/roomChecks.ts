import type { Relationship } from "./api";

/** The room's checks as the owner types. The server applies C1 and C3 again when it saves, and its
 * answer wins; these only show the state live. */

export const MIN_PEOPLE = 4;
export const HOLD_AT = 9;
export const MIN_REASON = 3;

/** Everyone listed and the owner. */
export const people = (listed: number) => listed + 1;

/** The session's estimated length in minutes for `n` people. */
export const estimate = (n: number) => 31 + 4 * n;

export const isHold = (n: number) => n >= HOLD_AT;

export const canAcknowledge = (reason: string) => reason.trim().length >= MIN_REASON;

export type RoomLevel = "needed" | "hold" | "acked" | "note" | "clear";

export interface RoomCheck {
  id: "C1" | "C2" | "C3" | "C4";
  level: RoomLevel;
  title: string;
  hint?: string;
}

/** C1-C4 for the listed people's relationships; `acked` is the reason a C3 Hold was acknowledged
 * with, or null while it isn't. */
export function roomChecks(relationships: Relationship[], acked: string | null): RoomCheck[] {
  const listed = relationships.length;
  const n = people(listed);
  const reports = relationships.filter((r) => r === "reports").length;
  const crowded = n >= 7 && n <= 8;
  const mostlyReports = listed > 0 && reports / listed > 0.5;
  return [
    n < MIN_PEOPLE
      ? {
          id: "C1",
          level: "needed",
          title: `Only ${n} people`,
          hint: `Totals need 4 or more answers. Add ${MIN_PEOPLE - n} more.`,
        }
      : { id: "C1", level: "clear", title: "At least 4 people" },
    crowded
      ? { id: "C2", level: "note", title: `${n} people`, hint: "Likely past 60 minutes. Book 75." }
      : { id: "C2", level: "clear", title: "Fits in an hour" },
    isHold(n)
      ? acked === null
        ? { id: "C3", level: "hold", title: `${n} people is too many`, hint: "Book 90 minutes and acknowledge." }
        : { id: "C3", level: "acked", title: `${n} people is too many`, hint: acked }
      : { id: "C3", level: "clear", title: "Not too big" },
    mostlyReports
      ? {
          id: "C4",
          level: "note",
          title: "Mostly your reports",
          hint: `${reports} of ${listed} report to you. Add a peer or someone from another team.`,
        }
      : { id: "C4", level: "clear", title: "A mix of people" },
  ];
}

/** Why "Continue to roles" is closed, or null when it is open. */
export function gate(checks: RoomCheck[]): string | null {
  if (checks.some((c) => c.level === "needed")) return "Add what’s needed to continue.";
  if (checks.some((c) => c.level === "hold")) return "Acknowledge the hold to continue.";
  return null;
}

export const GATE_OPEN = "The room looks right. Next, name the facilitator, skeptic and outsider.";
