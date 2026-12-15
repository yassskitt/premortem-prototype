import type { ConsoleRevote, ScreenVote, Tie, Vote, VoteResult } from "../../api";
import { Button, CheckRow } from "../../ui";

function titlesOf(results: VoteResult[] | null): Map<number, string> {
  return new Map((results ?? []).map((r) => [r.id, r.title]));
}

/** “A” and “B”, or “A”, “B” and “C”. */
function quoted(names: string[]): string {
  const q = names.map((n) => `“${n}”`);
  return q.length < 2 ? q.join("") : `${q.slice(0, -1).join(", ")} and ${q.at(-1)}`;
}

/** The revote's outcome once shown: the winner with both counts, and the loser when it goes on
 * the watch list; or that it tied too. */
export function revoteOutcome(revote: ConsoleRevote, titles: Map<number, string>, watch: Vote["watch"]): string {
  const [a = 0, b = 0] = revote.items;
  const count = (id: number) => revote.counts?.[String(id)] ?? 0;
  if (count(a) === count(b)) return "The revote tied too. You decide.";
  const [winner, loser] = count(a) > count(b) ? [a, b] : [b, a];
  const outcome = `✓ Revote: ${titles.get(winner)} ${count(winner)} – ${count(loser)}.`;
  return watch.some((w) => w.id === loser) ? `${outcome} ${titles.get(loser)} moves to the watch list.` : outcome;
}

interface TiePanelProps {
  tie: Tie | null;
  watch: Vote["watch"];
  revote: ConsoleRevote | null;
  results: VoteResult[] | null;
  readOnly: boolean;
  onCarry: () => Promise<void>;
  onRevote: () => Promise<void>;
  onShowRevote: () => Promise<void>;
}

/** The facilitator's choices for a tie: carry a pair at third, revote a pair, or (below, when
 * carrying isn't offered) choose. While a revote runs, only showing it. */
export function TiePanel({ tie, watch, revote, results, readOnly, onCarry, onRevote, onShowRevote }: TiePanelProps) {
  const titles = titlesOf(results);
  const running = revote !== null && !revote.shown;
  return (
    <section aria-label="Tie-break">
      {revote?.shown && <p className="hint">{revoteOutcome(revote, titles, watch)}</p>}
      {tie && (
        <CheckRow
          level="hold"
          title={tie.place === "third" ? "Tie at third place" : "Tie for the lead"}
          hint={`${quoted(tie.items.map((id) => titles.get(id) ?? ""))} ${tie.items.length > 2 ? "all" : "both"} have ${tie.votes} votes. You decide.`}
        />
      )}
      {running && (
        <>
          <p className="hint">Revote on phones · hidden until all {revote.of} vote</p>
          {!readOnly && (
            <p className="actions">
              <Button variant="primary" disabled={revote.in !== revote.of} onClick={() => void onShowRevote()}>
                Show the revote
              </Button>
            </p>
          )}
        </>
      )}
      {tie && !running && !readOnly && (
        <>
          {tie.carry && (
            <p className="actions">
              <Button variant="solid" onClick={() => void onCarry()}>
                Carry both
              </Button>{" "}
              <span className="hint">Correct 4 items · adds ~6 min</span>
            </p>
          )}
          {tie.revote && (
            <p className="actions">
              <Button variant="solid" onClick={() => void onRevote()}>
                Quick revote
              </Button>{" "}
              <span className="hint">1 vote each, between the two · ~30 sec</span>
            </p>
          )}
        </>
      )}
    </section>
  );
}

/** The shared screen's line under the results while a tie is open. */
export function TieCaption({ vote }: { vote: ScreenVote }) {
  if (vote.revote) {
    return (
      <p className="hint">
        Quick revote on phones · {vote.revote.in} of {vote.revote.of} in
      </p>
    );
  }
  const tie = vote.tie;
  if (!tie) return null;
  if (tie.items.length === 2 && tie.place === "third") {
    return (
      <CheckRow
        level="hold"
        title="Tie at 3rd"
        hint="The facilitator will carry both forward or call a quick revote. The lead and two more get a correction; the next two go on the watch list."
      />
    );
  }
  if (tie.items.length === 2) {
    return <CheckRow level="hold" title="Tie for the lead" hint="The facilitator will call a quick revote or choose." />;
  }
  return <p className="hint">The facilitator will choose.</p>;
}
