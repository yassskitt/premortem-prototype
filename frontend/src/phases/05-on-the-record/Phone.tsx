import { useState } from "react";

import {
  type JoinedPhoneState,
  type Note,
  type PhonePiece,
  markAlreadySaid,
  passTurn,
  shareNote,
  undoAlreadySaid,
} from "../../api";
import { railOf, turns, turnsLeft, turnsUntil } from "../../turns";
import { Button, Kicker, OffRecordCard, Piece, Title, TurnCard, TurnRail } from "../../ui";
import type { PhoneAct as Act, PhoneViewProps } from "../types";

export const LISTEN = "Listen. Replies open after the round.";
export const OWNER_HEARS = "Hear it, don't answer it.";
export const OWNER_REPLIES_LATER = "Replies open after the round. Your pieces count the same.";

function AlreadySaidPicker({ note, number, pieces, act }: { note: Note; number: number; pieces: PhonePiece[]; act: Act }) {
  const [piece, setPiece] = useState("");
  return (
    <li>
      <form
        className="note-edit"
        onSubmit={(event) => {
          event.preventDefault();
          if (piece) void act(() => markAlreadySaid(note.id, Number(piece)));
        }}
      >
        <label htmlFor={`already-said-${note.id}`}>
          <span className="note-number">{number}.</span> {note.text}
        </label>
        <select id={`already-said-${note.id}`} value={piece} onChange={(e) => setPiece(e.target.value)}>
          <option value="">Said in which piece?</option>
          {pieces.map((p) => (
            <option key={p.id} value={p.id}>
              {p.speaker}: {p.text}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          type="submit"
          aria-label={`Mark note ${number} already said`}
          disabled={!piece}
        >
          Said
        </Button>
      </form>
    </li>
  );
}

export const SHARE_MOST_IMPORTANT = "Share your most important piece that hasn't been said.";

/** The speaker's phone before they choose: pick one note, then share it, or pass. */
function YourTurn({ turn, available, act }: { turn: number; available: { note: Note; number: number }[]; act: Act }) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <>
      <Title standfirst={SHARE_MOST_IMPORTANT}>Your turn.</Title>
      <fieldset className="pick-note">
        <legend>Your notes · pick one</legend>
        {available.map(({ note, number }) => (
          <label key={note.id} className="pick-note-option">
            <input
              type="radio"
              name="note"
              value={note.id}
              checked={picked === note.id}
              onChange={() => setPicked(note.id)}
            />
            <span>
              <span className="note-number">{number}.</span> {note.text}
            </span>
          </label>
        ))}
      </fieldset>
      <p className="actions">
        <Button
          variant="primary"
          disabled={picked === null}
          onClick={() => {
            if (picked !== null) void act(() => shareNote(turn, picked));
          }}
        >
          Share this one
        </Button>
        <Button variant="secondary" onClick={() => void act(() => passTurn(turn))}>
          Pass this turn
        </Button>
      </p>
      <OffRecordCard />
    </>
  );
}

function OnTheRecord({ state, act }: { state: JoinedPhoneState; act: Act }) {
  const round = state.round;
  if (!round) return null;
  // Numbered as in 04, so a note keeps the number its author gave it there.
  const numbered = state.notes.map((note, i) => ({ note, number: i + 1 }));
  const available = numbered.filter(({ note }) => !note.shared && note.already_said === null);
  const marked = numbered.filter(({ note }) => note.already_said !== null);
  const pieceOf = (id: number | null) => round.pieces.find((p) => p.id === id);
  const othersPieces = round.pieces.filter((p) => p.speaker_id !== state.id);
  const myTurn = round.speaker?.id === state.id;

  if (myTurn && !round.chosen) return <YourTurn key={round.turn} turn={round.turn} available={available} act={act} />;

  const shared = pieceOf(round.piece);
  return (
    <>
      {myTurn ? (
        <>
          <Title>{shared ? "You shared" : "You passed"}</Title>
          {shared && <Piece text={shared.text} />}
        </>
      ) : !round.speaker ? (
        <Title>Everyone has passed</Title>
      ) : state.owner ? (
        <>
          <Title standfirst={available.length > 0 ? `${turns(turnsUntil(round, state.id))} until yours.` : undefined}>
            You go last.
          </Title>
          {shared && <Piece text={shared.text} />}
          <TurnRail people={railOf(round, state.id)} />
          <div className="ae-paper" aria-label="While others speak">
            <p className="label">{OWNER_HEARS}</p>
            <p className="hint">{OWNER_REPLIES_LATER}</p>
          </div>
        </>
      ) : (
        <TurnCard
          name={round.speaker.name}
          kicker="On the record"
          title={`${round.speaker.name} is speaking`}
          text={shared?.text}
        >
          <p className="hint">{LISTEN}</p>
          <p className="turns-left">{`${turns(turnsLeft(round))} left`}</p>
        </TurnCard>
      )}
      {!myTurn && available.length > 0 && othersPieces.length > 0 && (
        <>
          <Kicker tone="dim">Heard yours? Tap “Said”.</Kicker>
          <ol className="rows notes" aria-label="Mark already said">
            {available.map(({ note, number }) => (
              <AlreadySaidPicker key={note.id} note={note} number={number} pieces={othersPieces} act={act} />
            ))}
          </ol>
        </>
      )}
      {marked.length > 0 && (
        <>
          <Kicker tone="dim">Already said</Kicker>
          <ol className="rows notes" aria-label="Already said">
            {marked.map(({ note, number }) => (
              <li key={note.id}>
                <span>
                  <span className="note-number">{number}.</span> {note.text}
                  <span className="hint"> · in {pieceOf(note.already_said)?.speaker}'s piece</span>
                </span>
                {!myTurn && (
                  <Button
                    variant="secondary"
                    aria-label={`Undo already said, note ${number}`}
                    onClick={() => void act(() => undoAlreadySaid(note.id))}
                  >
                    Undo
                  </Button>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
      <OffRecordCard />
    </>
  );
}

export function OnTheRecordPhone({ state, act, chrome }: PhoneViewProps) {
  return (
    <>
      {chrome.lostConnection}
      <Kicker>
        Phase {state.phase.code} · {state.phase.name}
      </Kicker>
      {chrome.alert}
      <OnTheRecord state={state} act={act} />
      {chrome.joinedAs}
      {chrome.footer}
    </>
  );
}
