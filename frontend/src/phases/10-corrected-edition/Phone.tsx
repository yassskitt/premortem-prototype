import { useState } from "react";

import { type JoinedPhoneState, type OwnersCall, type PhoneClosing, answerClosing, makeCall } from "../../api";
import { CALLS } from "../../edition";
import { Button, Choices, CONFIDENCE_START, ConfidenceRating, Kicker, Title } from "../../ui";
import type { PhoneAct as Act, PhoneViewProps } from "../types";

export const CALL_ON_THE_RECORD = "On the record: shown on the shared screen.";
export const NOT_ANCHORED = "Your earlier answer isn't shown, so it can't anchor you.";

export const TOTALS_ONLY = "Totals only. Never shown or exported on their own.";
export const ANSWERS_COUNT = "Your answers count toward the room total. They're never shown or exported on their own.";

const SAID_ENDS: Record<number, string> = { 1: ", held a lot back", 5: ", said it all" };

/** "Said everything?" as a 1-5 rating. */
function SaidEverything({ value, onChange }: { value: number | undefined; onChange: (value: number) => void }) {
  return (
    <div className="said">
      <p id="said-everything" className="ae-confidence-question">
        Said everything? Did you say everything you wanted to about this plan?
      </p>
      <Choices
        compact
        labelledBy="said-everything"
        choices={[1, 2, 3, 4, 5].map((n) => ({ value: n, label: n, ariaLabel: `${n} of 5${SAID_ENDS[n] ?? ""}` }))}
        value={value}
        onChange={onChange}
      />
      <p className="ae-scale-ends" aria-hidden="true">
        <span>Held a lot back</span>
        <span>Said it all</span>
      </p>
    </div>
  );
}

interface ClosingFormProps {
  /** Whether the closing confidence is asked: answered at the start, not yet sealed. */
  askConfidence: boolean;
  act: Act;
}

/** 10's private questions, sealed together. */
function ClosingForm({ askConfidence, act }: ClosingFormProps) {
  const [confidence, setConfidence] = useState(CONFIDENCE_START);
  const [said, setSaid] = useState<number>();

  return (
    <form
      className="closing-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (said === undefined) return;
        void act(() => answerClosing(askConfidence ? { said_everything: said, confidence } : { said_everything: said }));
      }}
    >
      {askConfidence && (
        <section className="ae-paper">
          <ConfidenceRating
            id="closing-confidence"
            label="Now, how confident are you this plan will succeed?"
            value={confidence}
            onChange={setConfidence}
          />
          <p className="hint">{NOT_ANCHORED}</p>
        </section>
      )}
      <section className="ae-paper">
        <SaidEverything value={said} onChange={setSaid} />
      </section>
      <Button variant="primary" type="submit" disabled={said === undefined}>
        Seal my answers
      </Button>
    </form>
  );
}

/** The owner's call, made once. */
function OwnersCallForm({ made, act }: { made: boolean; act: Act }) {
  if (made) return <p className="ae-paper">Your call is in</p>;
  return (
    <div className="ae-paper">
      <p className="label">Your call, as the owner</p>
      <p className="hint">{CALL_ON_THE_RECORD}</p>
      <p className="actions">
        {(Object.keys(CALLS) as OwnersCall[]).map((call) => (
          <Button variant="secondary" key={call} onClick={() => void act(() => makeCall(call))}>
            {CALLS[call]}
          </Button>
        ))}
      </p>
    </div>
  );
}

/** Corrected edition (10), until the edition prints: the closing questions. */
function ClosingQuestions({ state, closing, act }: { state: JoinedPhoneState; closing: PhoneClosing; act: Act }) {
  const askConfidence = closing.ask_confidence === true && closing.confidence_sealed !== true;
  return (
    <>
      {closing.said_sealed ? (
        <section role="status">
          <Kicker tone="dim">✓ Sealed</Kicker>
          <Title>Thank you.</Title>
          <div className="ae-paper">
            <p className="sealed-line">Totals only.</p>
            <p className="hint">{ANSWERS_COUNT}</p>
          </div>
        </section>
      ) : (
        <>
          <Kicker tone="dim">Off the record · {state.name}</Kicker>
          <Title>{askConfidence ? "Two private questions." : "One private question."}</Title>
          <p className="hint">{TOTALS_ONLY}</p>
          <ClosingForm askConfidence={askConfidence} act={act} />
        </>
      )}
      {closing.call_made !== null && <OwnersCallForm made={closing.call_made} act={act} />}
    </>
  );
}

export function CorrectedEditionPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      {chrome.alert}
      {/* Shown only with a closing: see `hasPhaseData`. */}
      <ClosingQuestions state={state} closing={state.closing!} act={act} />
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
