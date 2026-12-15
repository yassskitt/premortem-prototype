/** The roles' checks as the owner types. The server applies R1-R4 again when it saves, and its
 * answer wins; these only show the state live. */

import type { KeptHold } from "./api";

export const MIN_REASON = 3;
export const FACILITATOR_MAX = 150;

export type Tag = "skeptic" | "outsider";
export type RoleLevel = "needed" | "hold" | "acked" | "clear";

export interface RoleCheck {
  id: "R1" | "R2" | "R3" | "R4";
  level: RoleLevel;
  title: string;
  hint?: string;
  /** For R3 and R4, the tag the check asks for. */
  tag?: Tag;
}

const key = (text: string) => text.trim().toLowerCase();

/** The first word of a name, as the invite greets them. */
export const firstWord = (name: string) => name.trim().split(/\s+/)[0] ?? "";

/** R1: the sign-in is the owner's, or the name is the owner's full name or its first word. */
export function isOwner(name: string, signIn: string, owner: { name: string; signIn: string }): boolean {
  if (key(signIn) !== "" && key(signIn) === key(owner.signIn)) return true;
  const full = key(owner.name);
  return full !== "" && [full, key(firstWord(owner.name))].includes(key(name));
}

/** R2: the room member whose whole name the facilitator's matches, if any. */
export function contributor<T extends { name: string }>(name: string, room: T[]): T | undefined {
  return key(name) === "" ? undefined : room.find((m) => key(m.name) === key(name));
}

export interface RolesDraft {
  name: string;
  signIn: string;
  /** The tagged member's name, or null while nobody is tagged. */
  skeptic: string | null;
  outsider: string | null;
  /** The reason a missing tag was acknowledged with, or null while it isn't. */
  acked: Record<Tag, string | null>;
}

const HOLDS: Record<Tag, { label: string; hint: string }> = {
  skeptic: { label: "Skeptic", hint: "A room of supporters finds fewer pieces." },
  outsider: { label: "Outsider", hint: "Someone outside the team spots what you all assume." },
};

function tagCheck(id: "R3" | "R4", tag: Tag, draft: RolesDraft): RoleCheck {
  const who = draft[tag];
  const reason = draft.acked[tag];
  if (who !== null) return { id, tag, level: "clear", title: `${HOLDS[tag].label}: ${who}` };
  if (reason !== null) return { id, tag, level: "acked", title: `No ${tag} · acknowledged`, hint: `Your reason: ${reason}` };
  return { id, tag, level: "hold", title: `No ${tag} named`, hint: HOLDS[tag].hint };
}

/** R1-R4 for the roles as typed, against the owner and the names in the room. */
export function roleChecks(draft: RolesDraft, owner: { name: string; signIn: string }, room: { name: string }[]): RoleCheck[] {
  const named = key(draft.name) !== "" && key(draft.signIn) !== "";
  const member = contributor(draft.name, room);
  const r1: RoleCheck = !named
    ? { id: "R1", level: "needed", title: "No facilitator", hint: "Name someone neutral." }
    : isOwner(draft.name, draft.signIn, owner)
      ? {
          id: "R1",
          level: "needed",
          title: "You can’t facilitate your own plan",
          hint: "The room needs someone neutral holding the rules.",
        }
      : { id: "R1", level: "clear", title: "Facilitator isn’t the owner" };
  const r2: RoleCheck = member
    ? {
        id: "R2",
        level: "needed",
        title: `${member.name} is a contributor`,
        hint: "Facilitators don’t write, vote or rate. Pick someone else, or remove them as a contributor.",
      }
    : { id: "R2", level: "clear", title: "Facilitator isn’t a contributor" };
  return [r1, r2, tagCheck("R3", "skeptic", draft), tagCheck("R4", "outsider", draft)];
}

/** Why "Save roles" is closed, or null when it is open. */
export function gate(checks: RoleCheck[]): string | null {
  const needed = checks.some((c) => c.level === "needed");
  const holds = checks.filter((c) => c.level === "hold").length;
  const parts = [];
  if (needed) parts.push("Add what’s needed");
  if (holds) parts.push(`${needed ? "acknowledge" : "Acknowledge"} ${holds} ${holds === 1 ? "hold" : "holds"}`);
  return parts.length ? `${parts.join(" and ")} to continue.` : null;
}

export const canAcknowledge = (reason: string) => reason.trim().length >= MIN_REASON;

/** The plan's name as it reads mid-sentence: its first letter lower-cased. */
export const midSentence = (name: string) => name.charAt(0).toLowerCase() + name.slice(1);

/** The facilitator's invite: who it greets, the plan, the date to meet before, and the link. */
export function inviteText(facilitator: string, plan: string, before: string, link: string): string {
  return `Hi ${firstWord(facilitator)}, would you facilitate a pre-mortem on our ${midSentence(plan)}? About an hour, before ${before}. Accept here: ${link}`;
}

const HOLD_LABELS: Record<KeptHold["id"], (n: number) => string> = {
  D6: () => "Already committed.",
  C3: (n) => `Room of ${n}.`,
  R3: () => "No skeptic.",
  R4: () => "No outsider.",
  S2: () => "Under two weeks before commitment.",
  S3: () => "Short slot.",
};

/** The holds the owner kept, each by its id, label and reason: "C3 Room of 10. Every lead". */
export function holdsLine(holds: KeptHold[], n: number): string {
  return holds.map((h) => `${h.id} ${HOLD_LABELS[h.id](n)} ${h.reason}`).join(" · ");
}
