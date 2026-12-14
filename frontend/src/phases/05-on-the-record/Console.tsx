import { type ConsolePiece, type Round, acknowledgeOwnerReply, nextSpeaker, ownerReplied } from "../../api";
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

interface SharingProps {
  round: Round<ConsolePiece>;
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
        <p role="status">Everyone has passed</p>
      )}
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
