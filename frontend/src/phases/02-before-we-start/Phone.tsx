import { useState } from "react";

import { type ConfidenceCount, sealConfidence, timeLeft } from "../../api";
import { Button, CONFIDENCE_START, ConfidenceRating, Kicker, PhaseTimer, SuccessLine, Title } from "../../ui";
import type { PhoneViewProps } from "../types";

export const BRIEF_KICKER = "02 · The story · ";
export const OFF_THE_RECORD_KICKER = "Off the record";
export const ONLY_YOU_SEE_THIS = "Only you see this";
export const SAVED_PRIVACY = "Nobody sees your number. The room sees only the total shift at the end.";

interface OpeningConfidenceProps {
  sealed: boolean;
  count: ConfidenceCount | null;
  onSeal: (confidence: number) => Promise<boolean>;
}

/** 02's private confidence, saved once. */
function OpeningConfidence({ sealed, count, onSeal }: OpeningConfidenceProps) {
  const [value, setValue] = useState(CONFIDENCE_START);

  if (sealed) {
    return (
      <>
        <section className="ae-paper" role="status">
          <p className="sealed-line">✓ Rating saved, off the record.</p>
          <p className="hint">{SAVED_PRIVACY}</p>
          {count && (
            <p className="hint tally">
              {count.in} of {count.of} saved
            </p>
          )}
        </section>
        <p className="hint">Next: the facilitator reads the headline.</p>
      </>
    );
  }
  return (
    <>
      <Kicker>{OFF_THE_RECORD_KICKER}</Kicker>
      <p className="hint">{ONLY_YOU_SEE_THIS}</p>
      <form
        className="ae-paper"
        onSubmit={(event) => {
          event.preventDefault();
          void onSeal(value);
        }}
      >
        <ConfidenceRating
          id="opening-confidence"
          label="How confident are you that this plan will succeed?"
          value={value}
          onChange={setValue}
        />
        <p className="hint">{SAVED_PRIVACY}</p>
        <Button variant="primary" type="submit">
          Save my rating
        </Button>
      </form>
      <p className="hint">Waiting for the facilitator.</p>
    </>
  );
}

export const OWNER_PLEDGED = "Has agreed to go last and not to rebut.";

interface PlanPeopleProps {
  owner: string;
  facilitator: string | null;
  pledged: boolean;
}

/** Who owns the plan and who runs the session, and whether the owner agreed to the pledge. */
function PlanPeople({ owner, facilitator, pledged }: PlanPeopleProps) {
  return (
    <>
      <p className="plan-people-row">
        <span>
          Owner <b>{owner}</b>
        </span>
        <span>
          Facilitator <b>{facilitator}</b>
        </span>
      </p>
      {pledged && <p className="hint">{OWNER_PLEDGED}</p>}
    </>
  );
}

/** 02's brief: the story, what success looks like, and the private confidence rating. */
export function BeforeWeStartPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        {BRIEF_KICKER}
        {state.decision_name}
      </Kicker>
      <Title>You're in, {state.name}</Title>
      {state.phase_clock && (
        <PhaseTimer
          secondsLeft={Math.max(0, timeLeft(state.phase_clock))}
          budget={state.phase_clock.budget_seconds}
        />
      )}
      <p className="story">{state.story}</p>
      {state.success && <SuccessLine>{state.success}</SuccessLine>}
      {state.plan_owner_name && (
        <PlanPeople owner={state.plan_owner_name} facilitator={state.facilitator_name} pledged={state.owner_pledged} />
      )}
      {chrome.alert}
      <OpeningConfidence
        sealed={state.confidence_sealed === true}
        count={state.confidence_count}
        onSeal={(confidence) => act(() => sealConfidence(confidence))}
      />
      {chrome.footer}
    </>
  );
}
