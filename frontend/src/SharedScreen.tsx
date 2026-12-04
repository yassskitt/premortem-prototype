import { useCallback } from "react";

import { ApiError, type Round, type ScreenPiece, screenState } from "./api";
import { ScreenBoard } from "./Board";
import { failureHeadline, formatCountdown } from "./headline";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";
import { QrCode } from "./QrCode";
import { Edition, WorkingItem } from "./Correction";
import { ScreenVote } from "./Vote";

const LAPTOP_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/** Opened on the laptop, phones can't reach this address, so a QR code for it would mislead. */
function onPublicAddress(): boolean {
  return !LAPTOP_HOSTS.has(window.location.hostname);
}

/** The QR code and, for typing, the address it leads to; on the public address only. */
function JoinQr({ code }: { code: string }) {
  return (
    <>
      <QrCode text={`${window.location.origin}/join/?code=${code}`} label="QR code to join on your phone" />
      <p className="join-address">{window.location.host}/join</p>
    </>
  );
}

/** Beside every phase after 02, so a latecomer can still join. A new name can't join in 10. */
function JoinCorner({ code }: { code: string }) {
  return (
    <aside className="join-corner" aria-label="Join">
      <p className="label">Join with code</p>
      <p className="join-code">{code}</p>
      {onPublicAddress() && <JoinQr code={code} />}
    </aside>
  );
}

/** The sharing round: speakers go on the record by name. */
function OnTheRecord({ round }: { round: Round<ScreenPiece> }) {
  const piece = round.pieces.find((p) => p.id === round.piece);
  return (
    <div className="columns">
      <section>
        {round.speaker ? (
          <>
            <p className="kicker">Speaking</p>
            <h1 className="screen-title screen-title-large">{round.speaker.name}</h1>
            {piece && <p className="piece">{piece.text}</p>}
          </>
        ) : (
          <h1 className="screen-title screen-title-large">Everyone has passed</h1>
        )}
        <p className="kicker">On the record</p>
        <ol className="rows pieces" aria-label="On the record">
          {round.pieces.map((p) => (
            <li key={p.id}>
              <span>
                <strong>{p.speaker}</strong>: {p.text}
              </span>
              {p.also_said > 0 && <span className="hint">Also said by {p.also_said}</span>}
            </li>
          ))}
        </ol>
      </section>
      <aside>
        <p className="kicker">Turn order</p>
        <ol className="order" aria-label="Turn order">
          {round.order.map((p) => (
            <li key={p.id} aria-current={p.id === round.speaker?.id ? "step" : undefined}>
              {p.name}
              {p.owner && " · Owner"}
            </li>
          ))}
        </ol>
      </aside>
    </div>
  );
}

/** The room's screen: read-only. Names appear only from 05, as speakers on the record. */
export function SharedScreen({ token }: { token: string }) {
  const load = useCallback(() => screenState(token), [token]);
  const { data: state, error, lost } = usePoll(load);
  const lostConnection = lost && (
    <p role="alert" className="error">
      Lost connection. Reopen this screen from the console's public link.
    </p>
  );

  if (!state) {
    return (
      <main className="page page-screen">
        <Masthead />
        {lostConnection}
        {error instanceof ApiError && error.status === 404 && (
          <h1 className="screen-title">There's no press day here.</h1>
        )}
      </main>
    );
  }

  const code = state.phase.code;
  const content = (
    <>
      {state.phase.code === "03" && <h1 className="failure-headline">{failureHeadline(state.decision_name)}</h1>}
      {state.phase.code === "04" && (
        <>
          <p className="kicker">Off the record</p>
          <h1 className="screen-title screen-title-large">Alone, in silence</h1>
          <p className="timer timer-large" aria-label="Time left">
            {formatCountdown(state.seconds_left ?? 0)}
          </p>
        </>
      )}
      {state.phase.code === "02" && (
        <div className="columns">
          <section>
            <p className="kicker">{state.decision_name}</p>
            <p className="story">{state.story}</p>
          </section>
          <aside aria-label="Join">
            <p className="label">Join with code</p>
            <p className="join-code">{state.join_code}</p>
            {onPublicAddress() ? (
              <JoinQr code={state.join_code} />
            ) : (
              <p className="hint">Open this screen from the console's public link</p>
            )}
            <p className="count">{state.here} here</p>
          </aside>
        </div>
      )}
      {state.phase.code === "05" && state.round && (
        <>
          <p className="kicker">On the record · pass {state.round.pass}</p>
          <OnTheRecord round={state.round} />
        </>
      )}
      {state.phase.code === "06b" && state.board && (
        <>
          <p className="kicker">Putting it together</p>
          <ScreenBoard board={state.board} />
        </>
      )}
      {state.phase.code === "07" && state.vote && (
        <>
          <p className="kicker">Choosing the lead</p>
          <ScreenVote vote={state.vote} />
        </>
      )}
      {state.phase.code === "08" && state.correction && (
        <>
          <p className="kicker">The correction</p>
          <WorkingItem correction={state.correction} />
        </>
      )}
      {state.closing?.printed && (
        <Edition decisionName={state.decision_name} closing={state.closing} items={state.correction?.items ?? []} />
      )}
      {!["02", "03", "04", "05", "06b", "07", "08"].includes(state.phase.code) && !state.closing?.printed && (
        <>
          <p className="kicker">Phase {state.phase.code}</p>
          <h1 className="screen-title screen-title-large">{state.phase.name}</h1>
        </>
      )}
    </>
  );

  return (
    <main className="page page-screen">
      <Masthead date={state.edition_date} />
      {lostConnection}
      {code === "02" || code === "10" ? (
        content
      ) : (
        <div className="with-join">
          <div>{content}</div>
          <JoinCorner code={state.join_code} />
        </div>
      )}
    </main>
  );
}
