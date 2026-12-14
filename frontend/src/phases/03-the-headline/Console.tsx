import { type ReactNode, useState } from "react";

import { type ConsoleState, advance } from "../../api";
import { OFF_THE_RECORD, formatCountdown, formatEditionDate, formatEditionDay } from "../../headline";
import { Button, Chip, Headline, Kicker, Title } from "../../ui";
import type { ConsoleViewProps } from "../types";

const CUE = "State it as fact, not a question. No “what if” or “imagine”. The room's job is to put the pieces together.";

/** 03's script, to read aloud word for word, with its pauses marked. */
function HeadlineScript({ state }: { state: ConsoleState }) {
  return (
    <>
      <div className="ae-paper read-aloud" aria-label="Read aloud">
        <p className="read-aloud-dateline">
          <span>The Advance Edition</span>
          <span>{formatEditionDate(state.edition_date)}</span>
        </p>
        <p>It's {formatEditionDay(state.edition_date)}.</p>
        <Kicker className="pause">‖ Pause</Kicker>
        <Headline name={state.decision_name} as="p" size="sm" line="Each of you may hold a piece of why." />
        <Kicker className="pause">‖ Pause · let it land</Kicker>
        <p className="read-aloud-instruction">{OFF_THE_RECORD}</p>
      </div>
      <p className="cue">
        <Chip>Cue</Chip> {CUE}
      </p>
      <section className="hold-frame" aria-label="Hold the frame">
        <div className="hold-frame-head">
          <Title as="h2" size="sm">
            Hold the frame
          </Title>
          <p className="hint">Softening the frame is the first mistake Klein names</p>
        </div>
        <div className="say-avoid">
          <div>
            <Kicker tone="ink">Say</Kicker>
            <ul className="rows" aria-label="Say">
              <li>“It failed.”</li>
              <li>“Why did it fail?”</li>
              <li>
                “What did <em>we</em> do, or not do?”
              </li>
            </ul>
          </div>
          <div>
            <Kicker>Avoid</Kicker>
            <ul className="rows" aria-label="Avoid">
              <li>
                <del>“What could go wrong?”</del>
              </li>
              <li>
                <del>“If it were to fail…”</del>
              </li>
              <li>
                <del>“Any risks we should think about?”</del>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

interface SequenceStepProps {
  number: number;
  title: string;
  caption: string;
  done?: boolean;
  children?: ReactNode;
}

function SequenceStep({ number, title, caption, done = false, children }: SequenceStepProps) {
  return (
    <li className={done ? "step step-done" : "step"}>
      <span className="step-number" aria-hidden="true">
        {number}
      </span>
      <span className="step-text">
        <strong>{title}</strong>
        <span className="hint">{caption}</span>
      </span>
      {children}
    </li>
  );
}

/** 03's next steps: the reveal already happened, reading is a reminder, then the clock. */
function HeadlineSequence({ writingSeconds, onGo }: { writingSeconds: number; onGo: () => void }) {
  // A reminder for the facilitator only: not kept anywhere, so a reload asks again.
  const [read, setRead] = useState(false);
  return (
    <section className="sequence" aria-label="Sequence">
      <Title as="h2" size="sm">
        Sequence
      </Title>
      <ol>
        <SequenceStep number={1} title="Reveal on every screen" caption="Phones and the shared screen switch together" done>
          <Chip level="clear" />
        </SequenceStep>
        <SequenceStep number={2} title="Read it aloud" caption="Slowly. Pause where marked." done={read}>
          {read ? (
            <Chip level="clear">✓ Read</Chip>
          ) : (
            <Button variant="secondary" onClick={() => setRead(true)}>
              Done
            </Button>
          )}
        </SequenceStep>
        <SequenceStep
          number={3}
          title={`Start the ${formatCountdown(writingSeconds)} clock`}
          caption="Phones open private notes"
        />
      </ol>
      <Button variant="primary" onClick={onGo}>
        Go off the record
      </Button>
      <p className="hint">
        {read ? "Ready. The clock starts on every phone at once." : "You can start now, but read it aloud first."}
      </p>
    </section>
  );
}

/** 03: the script to read aloud; live, the steps to go off the record. */
export function TheHeadlineConsole({ id, state, act, readOnly }: ConsoleViewProps) {
  return (
    <>
      <HeadlineScript state={state} />
      {!readOnly && (
        <HeadlineSequence
          writingSeconds={state.writing_seconds}
          onGo={() => act(() => advance(id, state.phase.code))}
        />
      )}
    </>
  );
}
