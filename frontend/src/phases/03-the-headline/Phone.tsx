import { formatEditionDate, headlineLine } from "../../headline";
import { Headline, Kicker } from "../../ui";
import type { PhoneViewProps } from "../types";

/** 03: the headline, and what makes a useful piece, while the phone waits for the clock. */
export function TheHeadlinePhone({ state, chrome }: PhoneViewProps) {
  return (
    <>
      <p className="dateline">{formatEditionDate(state.edition_date)}</p>
      {chrome.lostConnection}
      <Kicker>
        {state.phase.code} · {state.phase.name}
      </Kicker>
      <Headline name={state.decision_name} line={headlineLine(state.edition_date)} />
      <div className="ae-paper standby">
        <Kicker tone="dim">Standby · off the record next</Kicker>
        <p>Your notes open when the facilitator starts the clock. Only you can see them.</p>
      </div>
      <Kicker tone="dim">Useful pieces are</Kicker>
      <ol className="useful-pieces" aria-label="Useful pieces are">
        <li>
          <strong>Specific.</strong>
        </li>
        <li>
          <strong>About what we did.</strong> Or didn't do. Not just bad luck.
        </li>
        <li>
          <strong>Candid.</strong> Including decisions and how we made them.
        </li>
      </ol>
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
