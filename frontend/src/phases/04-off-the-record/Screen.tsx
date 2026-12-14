import type { ScreenState } from "../../api";
import { Kicker, PhaseTimer, Title, WRITING_PROMPT_STANDFIRST, WritingBar, WritingPrompt } from "../../ui";
import type { ScreenViewProps } from "../types";

export const ALONE_IN_SILENCE = "Alone, in silence. Only you can see your notes.";

/** Off the record: the clock in its two parts, the prompt once it arrives, and the room's count. */
function Writing({ state }: { state: ScreenState }) {
  const secondsLeft = state.seconds_left ?? 0;
  return (
    <>
      <div className="columns">
        <section>
          <Kicker>Off the record</Kicker>
          <Title size="lg">Alone, in silence</Title>
          <Kicker tone="dim">Time left</Kicker>
          <PhaseTimer secondsLeft={secondsLeft} size="lg" />
          <WritingBar
            writingSeconds={state.writing_seconds}
            promptAt={state.prompt_at_seconds_left}
            secondsLeft={secondsLeft}
            variant="screen"
          />
        </section>
        {secondsLeft <= state.prompt_at_seconds_left && (
          <section aria-label="New prompt">
            <Title size="lg" kicker="New prompt" standfirst={WRITING_PROMPT_STANDFIRST}>
              <WritingPrompt ending="led here" />
            </Title>
          </section>
        )}
      </div>
      <footer className="screen-foot">
        {state.notes_so_far !== null && (
          <p>
            <strong className="screen-foot-count">{state.notes_so_far}</strong> notes written so far
          </p>
        )}
        <p className="hint">{ALONE_IN_SILENCE}</p>
      </footer>
    </>
  );
}

export function OffTheRecordScreen({ state }: ScreenViewProps) {
  return <Writing state={state} />;
}
