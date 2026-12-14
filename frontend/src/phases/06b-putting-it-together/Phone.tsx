import { useState } from "react";

import { type PhoneQuestion, answerQuestion } from "../../api";
import { Button, Field, Kicker, Piece } from "../../ui";
import type { PhoneAct as Act, PhoneViewProps } from "../types";

export const MERGED_KEEP_NAMES = "Merged reasons keep your name and their +1s. Choosing the lead is next.";

function Question({ question, act }: { question: PhoneQuestion; act: Act }) {
  const [text, setText] = useState("");
  return (
    <form
      className="ae-paper"
      onSubmit={async (event) => {
        event.preventDefault();
        // The answer stays in its field if it is refused, so nothing typed is lost.
        if (await act(() => answerQuestion(question.id, text))) setText("");
      }}
    >
      <p className="label">The facilitator asks about your piece:</p>
      <Piece text={question.piece} />
      <p>{question.text}</p>
      <Field
        className="field-wide"
        label="Your answer"
        id="answer"
        multiline
        rows={4}
        maxLength={280}
        value={text}
        onChange={(e) => setText(e.target.value)}
      />
      <Button variant="primary" type="submit">
        Send answer
      </Button>
    </form>
  );
}

export function PuttingItTogetherPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      {chrome.alert}
      {state.question ? (
        // Keyed, so the next question starts with an empty answer.
        <Question key={state.question.id} question={state.question} act={act} />
      ) : (
        <>
          <p className="ae-paper">The facilitator is putting the pieces together.</p>
          <p className="hint">{MERGED_KEEP_NAMES}</p>
        </>
      )}
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
