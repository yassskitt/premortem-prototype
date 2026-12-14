import { OFF_THE_RECORD, formatCountdown, headlineLine } from "../../headline";
import { Headline, Kicker, NOTES_DELETED } from "../../ui";
import type { ScreenViewProps } from "../types";

/** 03: the headline, and what happens now and then. */
export function TheHeadlineScreen({ state }: ScreenViewProps) {
  return (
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
  );
}
