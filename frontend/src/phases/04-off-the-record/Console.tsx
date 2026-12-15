import { type ConsoleContributor, type ConsoleState } from "../../api";
import { formatCountdown } from "../../headline";
import { Chip, Kicker, PhaseTimer, WritingBar, WritingPrompt } from "../../ui";
import type { ConsoleViewProps } from "../types";

export const COUNTS_ONLY = "Counts only. You never see a note until it goes on the record.";
export const REPLIES_LOCKED = "Replies stay locked until everyone passes in a row.";

/** Under 04's advance: the phones stop by themselves, the round doesn't start by itself. */
export function writingOverCaption(writingSeconds: number): string {
  return `Phones show “Writing time is over” at ${formatCountdown(writingSeconds)}. You still start the round.`;
}

/** Under the notes counts in 04: what the facilitator can't see, and what comes after. */
function WritingRules() {
  return (
    <>
      <p className="hint">{COUNTS_ONLY}</p>
      <p className="hint">{REPLIES_LOCKED}</p>
    </>
  );
}

export const OWNER_LAST = "owner · last every pass";

/** The prompt time an early end would cut, while Advance may end writing with time left. */
export function holdText(secondsLeft: number): string {
  return `${formatCountdown(secondsLeft)} left in the prompt. Ending now cuts the “what did we do” time short.`;
}

/** Above 04's Advance: the order the round will start with and, when ending now would cut the
 * prompt short, by how much. */
export function NextOnTheRecord({ state, next }: { state: ConsoleState; next: string }) {
  const secondsLeft = state.seconds_left ?? 0;
  return (
    <>
      <ol className="rows next-order" aria-label={next}>
        {(state.next_order ?? []).map((p, i) => (
          <li key={p.id} className={p.owner ? "next-order-owner" : undefined}>
            <span className="next-order-n">{i + 1}</span>
            <span className="next-order-name">{p.name}</span>
            {p.owner && <span className="hint">{OWNER_LAST}</span>}
          </li>
        ))}
      </ol>
      {state.advance.allowed && secondsLeft > 0 && (
        <div className="ae-paper hold">
          <Chip level="hold" />
          <span>{holdText(secondsLeft)}</span>
        </div>
      )}
    </>
  );
}

export const NOTES_SO_FAR = "Contributors · notes so far";

function sinceLine(since: number): string {
  return since === 0 ? "none since prompt" : `+${since} since prompt`;
}

/** One pip per note: those before the prompt, then those since. */
function Pips({ before, since }: { before: number; since: number }) {
  return (
    <span className="pips" aria-hidden="true">
      {Array.from({ length: before }, (_, i) => (
        <span key={`b${i}`} className="pip pip-before" />
      ))}
      {Array.from({ length: since }, (_, i) => (
        <span key={`s${i}`} className="pip pip-since" />
      ))}
    </span>
  );
}

interface WritingLiveProps {
  contributors: ConsoleContributor[];
  secondsLeft: number;
  writingSeconds: number;
  promptAt: number;
}

/** Live 04: the clock in its two parts, what the phones show, and each person's counts. */
function WritingLive({ contributors, secondsLeft, writingSeconds, promptAt }: WritingLiveProps) {
  const sent = secondsLeft <= promptAt;
  const elapsed = writingSeconds - secondsLeft;
  return (
    <>
      {sent && secondsLeft > 0 && (
        <p>
          <Chip level="role">Prompt live</Chip>
        </p>
      )}
      <PhaseTimer secondsLeft={secondsLeft} />
      <p className="hint">
        left · {formatCountdown(elapsed)} of {formatCountdown(writingSeconds)}
      </p>
      <WritingBar writingSeconds={writingSeconds} promptAt={promptAt} secondsLeft={secondsLeft} variant="console" />
      {sent && (
        <div className="ae-paper read-aloud" aria-label="On phones now">
          <Kicker tone="dim">On phones now</Kicker>
          <p>
            “<WritingPrompt />”
          </p>
        </div>
      )}
      <Kicker tone="dim">{NOTES_SO_FAR}</Kicker>
      <ul className="rows" aria-label={NOTES_SO_FAR}>
        {contributors.map((c) => {
          const notes = c.notes ?? 0;
          const since = c.notes_since_prompt ?? 0;
          return (
            <li key={c.id} className="note-count">
              <span>{c.name}</span>
              <Pips before={notes - since} since={since} />
              <span>
                {notes}
                {sent && <span className="hint"> · {sinceLine(since)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint pip-legend">
        <span>
          <span className="pip pip-before" aria-hidden="true" /> Before the prompt
        </span>
        <span>
          <span className="pip pip-since" aria-hidden="true" /> Since “what did we do”
        </span>
      </p>
      <WritingRules />
    </>
  );
}

/** 04: live, the clock and each person's counts; looking back, the notes each person wrote. */
export function OffTheRecordConsole({ state, readOnly }: ConsoleViewProps) {
  if (!readOnly) {
    return (
      <WritingLive
        contributors={state.contributors}
        secondsLeft={state.seconds_left ?? 0}
        writingSeconds={state.writing_seconds}
        promptAt={state.prompt_at_seconds_left}
      />
    );
  }
  return (
    <>
      <Kicker tone="dim">Notes written</Kicker>
      <ul className="rows" aria-label="Notes written">
        {state.contributors.map((c) => (
          <li key={c.id}>
            <span>{c.name}</span>
            <span>{c.notes_written ?? "Joined later"}</span>
          </li>
        ))}
      </ul>
      <WritingRules />
    </>
  );
}
