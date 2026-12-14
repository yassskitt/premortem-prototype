import { type PhaseClock, timeLeft } from "../../api";
import { formatCountdown } from "../../headline";
import { Chip, Kicker, PhaseTimer, SUCCESS_LOOKS_LIKE } from "../../ui";
import { list } from "../../words";
import type { ConsoleViewProps } from "../types";

/** 02's Advance: it shows the room the headline. */
export const SHOW_THE_HEADLINE = (
  <>
    Show the headline <span aria-hidden="true">→</span>
  </>
);

export const VALUES_SEALED = "Values are sealed.";
const BEFORE_WE_START_SCRIPT =
  "Take two minutes to read the story on your phone. Then rate, privately, how confident you are this plan will succeed. Nobody sees your number, not me, not the owner. The room only sees the total, at the end.";
export const WHO_NOT_WHAT = "You see who has rated, never what. The room sees only the total shift, at close.";

/** 02's clock: time left against the budget, then the budget and what's been spent. */
function LobbyClock({ clock }: { clock: PhaseClock }) {
  return (
    <div className="lobby-clock">
      <PhaseTimer secondsLeft={timeLeft(clock)} budget={clock.budget_seconds} />
      <p className="hint">
        <span>budget {formatCountdown(clock.budget_seconds)}</span>
        <span>{formatCountdown(clock.elapsed_seconds)} elapsed</span>
      </p>
    </div>
  );
}

/** 02: the join code and the story; live, the script to read aloud, the clock and who hasn't sealed. */
export function BeforeWeStartConsole({ state, readOnly }: ConsoleViewProps) {
  const unsealed = state.contributors.filter((c) => c.confidence_sealed === false).map((c) => c.name);
  return (
    <>
      <p className="label">Join code</p>
      <p className="join-code">{state.join_code}</p>
      <p className="label">{state.decision_name}</p>
      <p className="story">{state.story}</p>
      {state.success && (
        <>
          <Kicker tone="dim">{SUCCESS_LOOKS_LIKE}</Kicker>
          <p className="story">{state.success}</p>
        </>
      )}
      {!readOnly && (
        <div className="ae-paper read-aloud" aria-label="Read aloud">
          <p className="read-aloud-head">
            <span className="ae-kicker">Say</span>
            <span className="hint">Read aloud · stay neutral</span>
          </p>
          <p>“{BEFORE_WE_START_SCRIPT}”</p>
        </div>
      )}
      {!readOnly && state.phase_clock && <LobbyClock clock={state.phase_clock} />}
      <p className="label">{VALUES_SEALED}</p>
      <p className="hint">{WHO_NOT_WHAT}</p>
      {!readOnly && unsealed.length > 0 && (
        <p>
          <Chip level="hold">Hold</Chip> Moving on now marks {list(unsealed)} as missing the first
          confidence answer. They can still write, share and help choose the lead.
        </p>
      )}
    </>
  );
}
