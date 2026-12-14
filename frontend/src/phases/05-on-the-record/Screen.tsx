import type { Round, ScreenPiece } from "../../api";
import { upNext } from "../../turns";
import { Chip, Kicker, Piece, Title, TurnCard } from "../../ui";
import type { ScreenViewProps } from "../types";

export const ALSO_SAID_KEY = "+n = others had it too";

/** The sharing round: speakers go on the record by name. */
function OnTheRecord({ round }: { round: Round<ScreenPiece> }) {
  const piece = round.pieces.find((p) => p.id === round.piece);
  const after = upNext(round);
  return (
    <div className="columns">
      <section>
        {!round.over && <Chip level="status">No replies yet</Chip>}
        {round.speaker ? (
          <TurnCard name={round.speaker.name} kicker="Now on the record" text={piece?.text} size="lg" />
        ) : (
          <Title size="lg">Everyone has passed</Title>
        )}
        {after.length > 0 && (
          <>
            <Kicker tone="dim">Up next</Kicker>
            <ol className="up-next" aria-label="Up next">
              {after.map((p) => (
                <li key={p.id}>
                  {p.name}
                  {p.owner && " · owner, always last"}
                </li>
              ))}
            </ol>
          </>
        )}
      </section>
      <aside>
        <div className="kicker-row">
          <Kicker tone="dim">{`The pieces so far · ${round.pieces.length}`}</Kicker>
          <p className="hint">{ALSO_SAID_KEY}</p>
        </div>
        <ol className="pieces" aria-label="On the record">
          {round.pieces.map((p) => (
            <li key={p.id}>
              <Piece text={p.text} author={p.speaker}>
                {p.also_said > 0 && <span className="also-said-count">+{p.also_said}</span>}
              </Piece>
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

export function OnTheRecordScreen({ state }: ScreenViewProps) {
  if (!state.round) return null;
  return (
    <>
      <Kicker>On the record · pass {state.round.pass}</Kicker>
      <OnTheRecord round={state.round} />
    </>
  );
}
