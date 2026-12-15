import { timeLeft } from "../../api";
import { JoinQr, onPublicAddress } from "../../joinQr";
import { Kicker, PhaseTimer, SuccessLine } from "../../ui";
import type { ScreenViewProps } from "../types";

export const RATE_PRIVATELY = "Then rate your confidence privately. Only the room total is ever shown.";
export const JOIN_ON_YOUR_PHONE = "Join on your phone";
export const NO_ACCOUNT_NAME_AND_EMAIL = "No account. Just your name and email.";

/** 02's lobby: the story beside how to join; nothing until there is a code to join with. */
export function BeforeWeStartScreen({ state }: ScreenViewProps) {
  if (!state.join_code) return null;
  return (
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
        {state.success && <SuccessLine>{state.success}</SuccessLine>}
        {state.plan_owner_name && (
          <div className="plan-people">
            <Kicker tone="dim">Owner</Kicker>
            <p className="plan-owner">{state.plan_owner_name}</p>
            <p className="hint">Facilitated by {state.facilitator_name}</p>
          </div>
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
  );
}
