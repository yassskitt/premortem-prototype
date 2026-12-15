import { type ConsolePiece, type ConsoleRound, acknowledgeOwnerReply, nextSpeaker, ownerReplied } from "../../api";
import { railOf } from "../../turns";
import { Button, CheckRow, Kicker, Piece, TurnCard, TurnRail } from "../../ui";
import type { Check, ConsoleChecksProps, ConsoleViewProps } from "../types";

export const ALSO_SAID_LEGEND = "Newest first · “+n” = others had it too";

/** The record, newest first; a piece others also said carries "+n" and their notes. */
function Pieces({ pieces }: { pieces: ConsolePiece[] }) {
  return (
    <ol className="pieces" aria-label="On the record">
      {[...pieces].reverse().map((p) => (
        <li key={p.id}>
          <Piece text={p.text} author={p.speaker}>
            {p.also_said.length > 0 && (
              <>
                <span className="also-said-count">+{p.also_said.length}</span>
                <ul className="also-said" aria-label={`Already said by others: ${p.text}`}>
                  {p.also_said.map((a, i) => (
                    <li key={i}>
                      {a.name}: {a.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Piece>
        </li>
      ))}
    </ol>
  );
}

/** How close the round is to its end: everyone still in the order passing in a row. */
function PassesInARow({ count, endsAt }: { count: number; endsAt: number }) {
  return (
    <div className="passes-in-a-row">
      <p className="passes-in-a-row-label">
        <span>Passes in a row</span>
        <span className="passes-in-a-row-count">
          <b>{count}</b>/{endsAt} · round ends at {endsAt}
        </span>
      </p>
      <span className="streak-pips" aria-hidden="true">
        {Array.from({ length: endsAt }, (_, i) => (
          <span key={i} className={i < count ? "streak-pip streak-pip-filled" : "streak-pip"} />
        ))}
      </span>
    </div>
  );
}

export const ROUND_COMPLETE = "The round is complete.";
export const ROUND_COMPLETE_HINT =
  "Everyone passed in a row. Discussion and clarifying questions are now unlocked.";
export const ROUND_CLOSED = "The round is closed.";
export const ROUND_CLOSED_HINT = "Discussion and clarifying questions are now unlocked.";

interface SharingProps {
  round: ConsoleRound;
  onNext: () => void;
  onOwnerReplied: () => void;
  /** Looking back at a finished 05: the order and the record, and no controls. */
  readOnly?: boolean;
}

export const NO_REPLIES = "No replies or rebuttals until the round ends, including from the owner.";

function Sharing({ round, onNext, onOwnerReplied, readOnly = false }: SharingProps) {
  const piece = round.pieces.find((p) => p.id === round.piece);
  return (
    <>
      <TurnRail people={railOf(round)} />
      {round.speaker ? (
        <TurnCard
          name={round.speaker.name}
          text={piece?.text}
          status={round.chosen ? `${round.speaker.name} passed` : "Choosing a note…"}
        >
          <p className="actions">
            {!round.chosen && (
              <Button variant="secondary" onClick={onNext}>
                Pass
              </Button>
            )}
            <Button variant="primary" disabled={!round.chosen} onClick={onNext}>
              Next speaker
            </Button>
          </p>
        </TurnCard>
      ) : (
        <div role="status" className="round-complete">
          <p className="round-complete-title">{round.last_pass ? ROUND_CLOSED : ROUND_COMPLETE}</p>
          <p>{round.last_pass ? ROUND_CLOSED_HINT : ROUND_COMPLETE_HINT}</p>
        </div>
      )}
      <PassesInARow count={round.passes_in_a_row} endsAt={round.round_ends_at} />
      {!readOnly && (
        <Button variant="secondary" onClick={onOwnerReplied}>
          Owner replied
        </Button>
      )}
      <Kicker tone="dim">On the record</Kicker>
      {round.pieces.length === 0 ? (
        <p className="hint">Nothing shared yet.</p>
      ) : (
        <>
          <p className="hint">{ALSO_SAID_LEGEND}</p>
          <Pieces pieces={round.pieces} />
        </>
      )}
      <p className="hint">{NO_REPLIES}</p>
    </>
  );
}

export function OnTheRecordConsole({ id, state, act, readOnly }: ConsoleViewProps) {
  const round = state.round;
  if (!round) return null;
  return (
    <Sharing
      round={round}
      onNext={() => act(() => nextSpeaker(id, round.turn))}
      onOwnerReplied={() => act(() => ownerReplied(id))}
      readOnly={readOnly}
    />
  );
}

/** L2: each owner reply not yet cued, with the cue to read and who is up next. */
export function ownerReplyChecks({ id, state, act }: ConsoleChecksProps): Check[] {
  const found: Check[] = [];
  const owner = state.contributors.find((c) => c.owner && !c.removed)?.name;
  const speaker = state.round?.speaker ?? null;
  const order = state.round?.order ?? [];
  const nextUp = speaker
    ? order.slice(order.findIndex((o) => o.id === speaker.id) + 1).find((o) => !o.owner)
    : undefined;
  for (const r of state.owner_replies.filter((r) => !r.acknowledged)) {
    found.push({
      key: `L2-${r.id}`,
      kind: "L2",
      row: (
        <CheckRow
          banner
          level="note"
          checkId="L2"
          title={
            r.speaker
              ? `${owner ?? "The owner"} is responding to ${r.speaker}'s reason`
              : `${owner ?? "The owner"} replied between turns`
          }
          hint={`Cue: “${owner ?? "The owner"}, hold that until the round ends.”${nextUp ? ` Next up, ${nextUp.name}.` : ""}`}
          action={
            <Button variant="solid" onClick={() => act(() => acknowledgeOwnerReply(id, r.id))}>
              Cue {owner ?? "the owner"}
            </Button>
          }
        />
      ),
      under: <p className="hint">Logs the time and whose turn it was, never what was said.</p>,
    });
  }
  return found;
}
