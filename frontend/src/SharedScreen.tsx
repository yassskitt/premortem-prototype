import { useCallback } from "react";

import { ApiError, type ScreenState, screenState, timeLeft } from "./api";
import { ScreenBoard } from "./Board";
import { OFF_THE_RECORD, failureHeadline, formatCountdown, formatEditionDate, headlineLine } from "./headline";
import { PHASE_VIEWS } from "./phases";
import { usePoll } from "./poll";
import { QrCode } from "./QrCode";
import { Edition, ScreenCorrection } from "./Correction";
import { tabTitle, useTabTitle } from "./title";
import { ScreenVote } from "./Vote";
import {
  Headline,
  Kicker,
  Masthead,
  NOTES_DELETED,
  PhaseTimer,
  Title,
  WRITING_PROMPT_STANDFIRST,
  WritingBar,
  WritingPrompt,
} from "./ui";

export const RATE_PRIVATELY = "Then rate your confidence privately. Only the room total is ever shown.";
export const ALONE_IN_SILENCE = "Alone, in silence. Only you can see your notes.";
export const BEFORE_WE_START_LINE = "Press day · Before we start · ";
export const SUCCESS_LOOKS_LIKE = "Success looks like";
export const JOIN_ON_YOUR_PHONE = "Join on your phone";
export const NO_ACCOUNT_NAME_AND_EMAIL = "No account. Just your name and email.";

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

/** Off the record: the clock in its two parts, the prompt once it arrives, and the room's count. */
function Writing({ state }: { state: ScreenState }) {
  const secondsLeft = state.seconds_left ?? 0;
  return (
    <>
      <div className="columns">
        <section>
          <Kicker>Off the record</Kicker>
          <Title size="lg">Alone, in silence</Title>
          <Kicker tone="dim">Time left</Kicker>
          <PhaseTimer secondsLeft={secondsLeft} size="lg" />
          <WritingBar
            writingSeconds={state.writing_seconds}
            promptAt={state.prompt_at_seconds_left}
            secondsLeft={secondsLeft}
            variant="screen"
          />
        </section>
        {secondsLeft <= state.prompt_at_seconds_left && (
          <section aria-label="New prompt">
            <Title size="lg" kicker="New prompt" standfirst={WRITING_PROMPT_STANDFIRST}>
              <WritingPrompt ending="led here" />
            </Title>
          </section>
        )}
      </div>
      <footer className="screen-foot">
        {state.notes_so_far !== null && (
          <p>
            <strong className="screen-foot-count">{state.notes_so_far}</strong> notes written so far
          </p>
        )}
        <p className="hint">{ALONE_IN_SILENCE}</p>
      </footer>
    </>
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

  useTabTitle(state && tabTitle("Screen", state.decision_name));

  if (!state) {
    return (
      <main className="page page-screen">
        <Masthead />
        {lostConnection}
        {error instanceof ApiError && error.status === 404 && (
          <Title>There's no press day here.</Title>
        )}
      </main>
    );
  }

  const code = state.phase.code;
  const PhaseView = PHASE_VIEWS[code]?.Screen;
  const content = (
    <>
      {state.phase.code === "03" && (
        <>
          <Headline
            name={state.decision_name}
            size="lg"
            line={
              <>
                {headlineLine(state.edition_date)} <strong className="accent">Put them together today.</strong>
              </>
            }
          />
          <div className="now-then">
            <section>
              <Kicker>Now · off the record</Kicker>
              <p className="now-then-now">{OFF_THE_RECORD}</p>
            </section>
            <section>
              <Kicker tone="dim">Then · on the record</Kicker>
              <p>Notes stay on your phone. On your turn, you choose what to share. {NOTES_DELETED}</p>
            </section>
            <section aria-label="Time">
              <Kicker tone="dim">Time</Kicker>
              <p className="now-then-time">{formatCountdown(state.writing_seconds)}</p>
              <p className="hint">Writing opens on your phone</p>
            </section>
          </div>
        </>
      )}
      {state.phase.code === "04" && <Writing state={state} />}
      {state.phase.code === "02" && state.join_code && (
        <div className="columns">
          <section>
            {state.phase_clock && (
              <PhaseTimer
                secondsLeft={Math.max(0, timeLeft(state.phase_clock))}
                budget={state.phase_clock.budget_seconds}
                size="lg"
              />
            )}
            <Kicker>{state.decision_name}</Kicker>
            <p className="story">{state.story}</p>
            {state.success && (
              <>
                <Kicker tone="dim">{SUCCESS_LOOKS_LIKE}</Kicker>
                <p className="story">{state.success}</p>
              </>
            )}
            <p className="hint">{RATE_PRIVATELY}</p>
          </section>
          <aside aria-label="Join">
            <p className="label">{JOIN_ON_YOUR_PHONE}</p>
            <p className="join-code">{state.join_code}</p>
            {onPublicAddress() ? (
              <JoinQr code={state.join_code} />
            ) : (
              <p className="hint">Open this screen from the console's public link</p>
            )}
            <p className="hint">{NO_ACCOUNT_NAME_AND_EMAIL}</p>
            <p className="count">{state.here} here</p>
          </aside>
        </div>
      )}
      {PhaseView && <PhaseView state={state} />}
      {state.phase.code === "06b" && state.board && (
        <>
          <Kicker>Putting it together</Kicker>
          <ScreenBoard board={state.board} />
        </>
      )}
      {state.phase.code === "07" && state.vote && (
        <>
          <Kicker>Choosing the lead</Kicker>
          <ScreenVote vote={state.vote} />
        </>
      )}
      {state.phase.code === "08" && state.correction && (
        <>
          <Kicker>The correction</Kicker>
          <ScreenCorrection correction={state.correction} />
        </>
      )}
      {state.closing?.printed && (
        <Edition
          decisionName={state.decision_name}
          closing={state.closing}
          items={state.correction?.items ?? []}
          size="lg"
        />
      )}
      {!["02", "03", "04", "05", "06b", "07", "08"].includes(state.phase.code) && !state.closing?.printed && (
        <>
          <Kicker>Phase {state.phase.code}</Kicker>
          <Title size="lg">{state.phase.name}</Title>
        </>
      )}
    </>
  );

  return (
    <main className="page page-screen">
      <Masthead
        date={
          code === "04"
            ? `Off the record · ${failureHeadline(state.decision_name)}`
            : code === "03"
              ? `Press day · Printed in advance for ${formatEditionDate(state.edition_date)}`
            : code === "02"
              ? `${BEFORE_WE_START_LINE}${formatEditionDate(state.edition_date)}`
              : formatEditionDate(state.edition_date)
        }
      />
      {lostConnection}
      {code === "02" || code === "10" ? (
        content
      ) : (
        <div className="with-join">
          <div>{content}</div>
          {state.join_code && <JoinCorner code={state.join_code} />}
        </div>
      )}
    </main>
  );
}
