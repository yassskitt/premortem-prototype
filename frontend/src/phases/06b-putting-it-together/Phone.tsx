import { useState } from "react";

import { type PhoneQuestion, answerAloud, answerQuestion } from "../../api";
import { Button, Field, Kicker, Piece, Title } from "../../ui";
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
      <p className="label">Your reason</p>
      <Piece text={question.piece} />
      <Title as="h2">{question.text}</Title>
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
      <span className="actions">
        <Button variant="primary" type="submit">
          Send
        </Button>
        <Button variant="secondary" onClick={() => void act(() => answerAloud(question.id))}>
          {"I'll say it"}
        </Button>
      </span>
    </form>
  );
}

export function PuttingItTogetherPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        {state.question
          ? `The facilitator has a question · ${state.name}`
          : `Phase ${state.phase.code} · ${state.phase.name}`}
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
