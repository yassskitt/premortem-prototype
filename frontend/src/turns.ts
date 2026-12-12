import type { InOrder, Round } from "./api";
import type { RailPerson } from "./ui";

/** The speaker's place in the order, or -1 once the round is over. */
function speakerAt(round: Round<unknown>): number {
  return round.speaker === null ? -1 : round.order.findIndex((p) => p.id === round.speaker?.id);
}

/**
 * Each person in the order with their mark this pass: done before the speaker, now, next right after,
 * and the owner last otherwise (or "you" on the owner's own phone). Once the round is over, everyone is done.
 */
export function railOf(round: Round<unknown>, you?: number): RailPerson[] {
  const at = speakerAt(round);
  return round.order.map((p, i) => {
    let mark: RailPerson["mark"] = null;
    if (round.over) mark = "done";
    else if (i < at) mark = "done";
    else if (i === at) mark = "now";
    else if (at >= 0 && i === at + 1) mark = "next";
    else if (p.owner) mark = p.id === you ? "you" : "last";
    return { id: p.id, name: p.name, mark };
  });
}

/** Those after the speaker in this pass, in order; empty once the round is over. */
export function upNext(round: Round<unknown>): InOrder[] {
  const at = speakerAt(round);
  return at < 0 ? [] : round.order.slice(at + 1);
}

/** Turns still to go in this pass, the current one included; 0 once the round is over. */
export function turnsLeft(round: Round<unknown>): number {
  const at = speakerAt(round);
  return at < 0 ? 0 : round.order.length - at;
}

/** Places in the order from the speaker's, included, to `id`'s, excluded. */
export function turnsUntil(round: Round<unknown>, id: number): number {
  const at = speakerAt(round);
  return at < 0 ? 0 : round.order.findIndex((p) => p.id === id) - at;
}

/** "1 turn" or "N turns". */
export function turns(n: number): string {
  return n === 1 ? "1 turn" : `${n} turns`;
}
