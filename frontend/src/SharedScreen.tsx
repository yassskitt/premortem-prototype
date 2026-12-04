import { useCallback } from "react";

import { ApiError, screenState } from "./api";
import { failureHeadline, formatCountdown } from "./headline";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";

/** The room's screen: read-only, and never shows a contributor's name. */
export function SharedScreen({ token }: { token: string }) {
  const load = useCallback(() => screenState(token), [token]);
  const { data: state, error } = usePoll(load);

  if (!state) {
    return (
      <main className="page page-screen">
        <Masthead />
        {error instanceof ApiError && error.status === 404 && (
          <h1 className="screen-title">There's no press day here.</h1>
        )}
      </main>
    );
  }

  return (
    <main className="page page-screen">
      <Masthead date={state.edition_date} />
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
          <aside>
            <p className="label">Join with code</p>
            <p className="join-code">{state.join_code}</p>
            <p className="count">{state.here} here</p>
          </aside>
        </div>
      )}
      {!["02", "03", "04"].includes(state.phase.code) && (
        <>
          <p className="kicker">Phase {state.phase.code}</p>
          <h1 className="screen-title screen-title-large">{state.phase.name}</h1>
        </>
      )}
    </main>
  );
}
