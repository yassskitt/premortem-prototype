import { useCallback } from "react";

import { ApiError, type ScreenState, screenState } from "./api";
import { Edition } from "./edition";
import { failureHeadline, formatEditionDate } from "./headline";
import { JoinQr, onPublicAddress } from "./joinQr";
import { PHASE_VIEWS, hasPhaseData } from "./phases";
import { usePoll } from "./poll";
import { tabTitle, useTabTitle } from "./title";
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

/** 06b's line: the pieces narrowing to what the room will choose from; null on an empty board. */
function puttingItTogetherLine(board: ScreenState["board"]): string | null {
  if (!board || board.items.length === 0) return null;
  const pieces = board.items.reduce((sum, item) => sum + item.pieces.length, 0);
  return `Putting it together · ${pieces} ${pieces === 1 ? "piece" : "pieces"} → ${board.items.length} to choose from`;
}

/** The masthead's line: a phase's own where it has one, else the edition date. */
function mastheadLine(state: ScreenState): string {
  const date = formatEditionDate(state.edition_date);
  switch (state.phase.code) {
    case "02":
      return `${BEFORE_WE_START_LINE}${date}`;
    case "03":
      return `Press day · Printed in advance for ${date}`;
    case "04":
      return `Off the record · ${failureHeadline(state.decision_name)}`;
    case "06b":
      return puttingItTogetherLine(state.board) ?? date;
    default:
      return date;
  }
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
  const PhaseView = hasPhaseData(state, code) ? PHASE_VIEWS[code]?.Screen : undefined;
  const content = (
    <>
      {state.ended_at && (
        <p role="status" className="ended">
          This press day has ended.
        </p>
      )}
      {state.closing?.printed && (
        <Edition
          decisionName={state.decision_name}
          closing={state.closing}
          items={state.correction?.items ?? []}
          size="lg"
          withRecord={false}
        />
      )}
      {PhaseView && <PhaseView state={state} />}
      {!PhaseView && !state.closing?.printed && (
        <>
          <Kicker>Phase {state.phase.code}</Kicker>
          <Title size="lg">{state.phase.name}</Title>
        </>
      )}
    </>
  );

  return (
    <main className="page page-screen">
      <Masthead date={mastheadLine(state)} />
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
