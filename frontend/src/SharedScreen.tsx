import { useCallback } from "react";

import { ApiError, screenState } from "./api";
import { ScreenBoard } from "./Board";
import { failureHeadline, formatEditionDate } from "./headline";
import { JoinQr, onPublicAddress } from "./joinQr";
import { PHASE_VIEWS } from "./phases";
import { usePoll } from "./poll";
import { Edition, ScreenCorrection } from "./Correction";
import { tabTitle, useTabTitle } from "./title";
import { ScreenVote } from "./Vote";
import { Kicker, Masthead, Title } from "./ui";

export const BEFORE_WE_START_LINE = "Press day · Before we start · ";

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
