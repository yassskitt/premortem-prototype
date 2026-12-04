import { type FormEvent, useEffect, useState } from "react";

import {
  ApiError,
  type JoinedPhoneState,
  type Note,
  type PhonePiece,
  type PhoneQuestion,
  type PhoneState,
  type OwnersCall,
  type PhoneClosing,
  addNote,
  answerClosing,
  answerQuestion,
  castVotes,
  deleteNote,
  editNote,
  join,
  makeCall,
  markAlreadySaid,
  passTurn,
  phoneState,
  primeCsrf,
  sealConfidence,
  shareNote,
  undoAlreadySaid,
} from "./api";
import { CALLS, Edition, PRIVACY, WorkingItem } from "./Correction";
import { WRITING_PROMPT, failureHeadline, formatCountdown } from "./headline";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";
import { PhoneVote } from "./Vote";

/** The code in a join link (/join/?code=...), or "". */
function linkCode(): string {
  return new URLSearchParams(window.location.search).get("code") ?? "";
}

function JoinForm({ onJoined, title }: { onJoined: (state: PhoneState) => void; title: string }) {
  const [code, setCode] = useState(linkCode);
  const [name, setName] = useState("");
  // Asked for once the name turns out to be taken, so the person can take their place back.
  const [askRejoinCode, setAskRejoinCode] = useState(false);
  const [rejoinCode, setRejoinCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      onJoined(await join(code, name, askRejoinCode ? rejoinCode : undefined));
    } catch (e) {
      if (e instanceof ApiError && e.needsRejoinCode) setAskRejoinCode(true);
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <h1 className="screen-title">{title}</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="code">Join code</label>
        <input id="code" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="name">Your name</label>
        <input id="name" autoComplete="given-name" maxLength={40} value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      {askRejoinCode && (
        <div className="field">
          <label htmlFor="rejoin-code">Rejoin code</label>
          <input
            id="rejoin-code"
            autoCapitalize="characters"
            autoComplete="off"
            maxLength={6}
            value={rejoinCode}
            onChange={(e) => setRejoinCode(e.target.value)}
          />
        </div>
      )}
      <button type="submit" className="pill pill-primary">
        Join
      </button>
    </form>
  );
}

type Act = (action: () => Promise<PhoneState>) => Promise<boolean>;

interface ConfidenceProps {
  decisionName: string;
  sealed: boolean;
  onSeal: (confidence: number) => Promise<boolean>;
}

/** The private confidence question, asked at the start and again at the close. */
function Confidence({ decisionName, sealed, onSeal }: ConfidenceProps) {
  const [choice, setChoice] = useState<number>();

  if (sealed) {
    return <p className="paper">Sealed</p>;
  }
  return (
    <form
      className="paper"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice !== undefined) void onSeal(choice);
      }}
    >
      <fieldset className="scale">
        <legend>How confident are you that {decisionName} will succeed?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n}>
            <input type="radio" name="confidence" value={n} checked={choice === n} onChange={() => setChoice(n)} />
            {n}
            {n === 1 && " Not at all"}
            {n === 5 && " Very"}
          </label>
        ))}
      </fieldset>
      <p className="hint">{PRIVACY}</p>
      <button type="submit" className="pill pill-primary" disabled={choice === undefined}>
        Seal my answer
      </button>
    </form>
  );
}

/** "Said everything?", sealed once answered. */
function SaidEverything({ sealed, act }: { sealed: boolean; act: Act }) {
  if (sealed) return <p className="paper">Sealed</p>;
  return (
    <div className="paper">
      <p className="label">Said everything?</p>
      <p className="actions">
        <button type="button" className="pill pill-secondary" onClick={() => void act(() => answerClosing({ said_everything: true }))}>
          Yes
        </button>
        <button type="button" className="pill pill-secondary" onClick={() => void act(() => answerClosing({ said_everything: false }))}>
          Not quite
        </button>
      </p>
      <p className="hint">{PRIVACY}</p>
    </div>
  );
}

/** The owner's call, made once. */
function OwnersCallForm({ made, act }: { made: boolean; act: Act }) {
  if (made) return <p className="paper">Your call is in</p>;
  return (
    <div className="paper">
      <p className="label">Your call, as the owner</p>
      <p className="actions">
        {(Object.keys(CALLS) as OwnersCall[]).map((call) => (
          <button key={call} type="button" className="pill pill-secondary" onClick={() => void act(() => makeCall(call))}>
            {CALLS[call]}
          </button>
        ))}
      </p>
    </div>
  );
}

/** Corrected edition (10): the closing questions until the edition prints, then the edition. */
function ClosingQuestions({ state, closing, act }: { state: JoinedPhoneState; closing: PhoneClosing; act: Act }) {
  if (closing.printed) {
    return <Edition decisionName={state.decision_name} closing={closing} items={state.correction?.items ?? []} />;
  }
  return (
    <>
      <h1 className="screen-title">Before the edition prints</h1>
      {closing.ask_confidence && (
        <Confidence
          decisionName={state.decision_name}
          sealed={closing.confidence_sealed}
          onSeal={(confidence) => act(() => answerClosing({ confidence }))}
        />
      )}
      <SaidEverything sealed={closing.said_sealed} act={act} />
      {closing.call_made !== null && <OwnersCallForm made={closing.call_made} act={act} />}
    </>
  );
}

interface NoteRowProps {
  note: Note;
  number: number;
  /** Whether writing time is still open, so the note can change. */
  open: boolean;
  act: Act;
}

function NoteRow({ note, number, open, act }: NoteRowProps) {
  const [draft, setDraft] = useState<string>();

  // An edit under way stays on screen when writing closes, so a refused edit keeps its text.
  if (draft !== undefined) {
    return (
      <li>
        <form
          className="note-edit"
          onSubmit={async (event) => {
            event.preventDefault();
            if (await act(() => editNote(note.id, draft))) setDraft(undefined);
          }}
        >
          <label htmlFor={`note-${note.id}`}>Note {number}</label>
          <textarea id={`note-${note.id}`} value={draft} onChange={(e) => setDraft(e.target.value)} />
          <div className="actions">
            <button type="submit" className="pill pill-secondary" disabled={!open}>
              Save
            </button>
            <button type="button" className="pill pill-secondary" onClick={() => setDraft(undefined)}>
              Cancel
            </button>
          </div>
        </form>
      </li>
    );
  }
  return (
    <li>
      <span>
        <span className="note-number">{number}.</span> {note.text}
      </span>
      {open && (
        <span className="actions">
          <button
            type="button"
            className="pill pill-secondary"
            aria-label={`Edit note ${number}`}
            onClick={() => setDraft(note.text)}
          >
            Edit
          </button>
          <button
            type="button"
            className="pill pill-secondary"
            aria-label={`Delete note ${number}`}
            onClick={() => void act(() => deleteNote(note.id))}
          >
            Delete
          </button>
        </span>
      )}
    </li>
  );
}

function OffTheRecord({ state, act }: { state: JoinedPhoneState; act: Act }) {
  const [text, setText] = useState("");
  const secondsLeft = state.seconds_left ?? 0;
  const open = secondsLeft > 0;

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    // The text stays in the field if the note is refused, so nothing typed is lost.
    if (await act(() => addNote(text))) setText("");
  }

  return (
    <>
      <p className="kicker">
        Phase {state.phase.code} · {state.phase.name}
      </p>
      <p className="timer" aria-label="Time left">
        {formatCountdown(secondsLeft)}
      </p>
      <h1 className="screen-title">Alone, in silence, write every reason it failed.</h1>
      {open && secondsLeft <= state.prompt_at_seconds_left && <p className="prompt">{WRITING_PROMPT}</p>}
      <ol className="rows notes" aria-label="Your notes">
        {state.notes.map((note, i) => (
          <NoteRow key={note.id} note={note} number={i + 1} open={open} act={act} />
        ))}
      </ol>
      {!open && <p role="status">Writing time is over</p>}
      <form onSubmit={onAdd}>
        <div className="field field-wide">
          <label htmlFor="new-note">One reason</label>
          <textarea id="new-note" value={text} disabled={!open} onChange={(e) => setText(e.target.value)} />
        </div>
        <button type="submit" className="pill pill-primary" disabled={!open}>
          Add note
        </button>
      </form>
      <DeletedAfterSharing />
    </>
  );
}

function DeletedAfterSharing() {
  return (
    <p className="paper off-the-record">Unshared notes are deleted after the sharing round. Only the count is kept.</p>
  );
}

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
        <button
          type="submit"
          className="pill pill-secondary"
          aria-label={`Mark note ${number} already said`}
          disabled={!piece}
        >
          Already said
        </button>
      </form>
    </li>
  );
}

function OnTheRecord({ state, act }: { state: JoinedPhoneState; act: Act }) {
  const round = state.round;
  if (!round) return null;
  // Numbered as in 04, so a note keeps the number it was written with.
  const numbered = state.notes.map((note, i) => ({ note, number: i + 1 }));
  const available = numbered.filter(({ note }) => !note.shared && note.already_said === null);
  const marked = numbered.filter(({ note }) => note.already_said !== null);
  const pieceOf = (id: number | null) => round.pieces.find((p) => p.id === id);
  const othersPieces = round.pieces.filter((p) => p.speaker_id !== state.id);
  const myTurn = round.speaker?.id === state.id;

  if (myTurn && !round.chosen) {
    return (
      <>
        <h1 className="screen-title">Your turn: pick one note to share</h1>
        <ol className="rows notes" aria-label="Your notes">
          {available.map(({ note, number }) => (
            <li key={note.id}>
              <span>
                <span className="note-number">{number}.</span> {note.text}
              </span>
              <button
                type="button"
                className="pill pill-primary"
                aria-label={`Share note ${number}`}
                onClick={() => void act(() => shareNote(round.turn, note.id))}
              >
                Share
              </button>
            </li>
          ))}
        </ol>
        <button type="button" className="pill pill-secondary" onClick={() => void act(() => passTurn(round.turn))}>
          Pass
        </button>
        <DeletedAfterSharing />
      </>
    );
  }

  const shared = pieceOf(round.piece);
  return (
    <>
      {myTurn ? (
        <h1 className="screen-title">{shared ? "You shared" : "You passed"}</h1>
      ) : round.speaker ? (
        <h1 className="screen-title">Now: {round.speaker.name}</h1>
      ) : (
        <h1 className="screen-title">Everyone has passed</h1>
      )}
      {shared && <p className="piece">{shared.text}</p>}
      <ol className="order" aria-label="Turn order">
        {round.order.map((p) => (
          <li key={p.id} aria-current={p.id === round.speaker?.id ? "step" : undefined}>
            {p.id === state.id ? "You" : p.name}
            {p.owner && " · Owner"}
          </li>
        ))}
      </ol>
      {state.owner && <p className="hint">You go last</p>}
      {!myTurn && available.length > 0 && othersPieces.length > 0 && (
        <>
          <p className="kicker">Already said by someone else?</p>
          <ol className="rows notes" aria-label="Mark already said">
            {available.map(({ note, number }) => (
              <AlreadySaidPicker key={note.id} note={note} number={number} pieces={othersPieces} act={act} />
            ))}
          </ol>
        </>
      )}
      {marked.length > 0 && (
        <>
          <p className="kicker">Already said</p>
          <ol className="rows notes" aria-label="Already said">
            {marked.map(({ note, number }) => (
              <li key={note.id}>
                <span>
                  <span className="note-number">{number}.</span> {note.text}
                  <span className="hint"> · in {pieceOf(note.already_said)?.speaker}'s piece</span>
                </span>
                {!myTurn && (
                  <button
                    type="button"
                    className="pill pill-secondary"
                    aria-label={`Undo already said, note ${number}`}
                    onClick={() => void act(() => undoAlreadySaid(note.id))}
                  >
                    Undo
                  </button>
                )}
              </li>
            ))}
          </ol>
        </>
      )}
      <DeletedAfterSharing />
    </>
  );
}

function Question({ question, act }: { question: PhoneQuestion; act: Act }) {
  const [text, setText] = useState("");
  return (
    <form
      className="paper"
      onSubmit={async (event) => {
        event.preventDefault();
        // The answer stays in its field if it is refused, so nothing typed is lost.
        if (await act(() => answerQuestion(question.id, text))) setText("");
      }}
    >
      <p className="label">The facilitator asks about your piece:</p>
      <p className="piece">{question.piece}</p>
      <p>{question.text}</p>
      <div className="field field-wide">
        <label htmlFor="answer">Your answer</label>
        <textarea id="answer" maxLength={280} value={text} onChange={(e) => setText(e.target.value)} />
      </div>
      <button type="submit" className="pill pill-primary">
        Send answer
      </button>
    </form>
  );
}

interface JoinedProps {
  initial: PhoneState;
  onJoined: (state: PhoneState) => void;
  /** Show the join form; the place stays on the server, so a reload comes back to it. */
  onJoinAnother: () => void;
}

function Joined({ initial, onJoined, onJoinAnother }: JoinedProps) {
  const { data, lost, replace } = usePoll(phoneState);
  const [error, setError] = useState<string | null>(null);
  const state = data ?? initial;

  /** Run a write and show the state it returns; false, with the reason shown, if it was refused. */
  const act: Act = async (action) => {
    setError(null);
    try {
      replace(await action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  if (state.moved) {
    return (
      <>
        <p role="status" className="error">
          You rejoined on another device
        </p>
        <JoinForm onJoined={onJoined} title="Join the press day" />
      </>
    );
  }
  if (state.removed) {
    return (
      <>
        <p role="status" className="error">
          The facilitator removed you from this press day.
        </p>
        <JoinForm onJoined={onJoined} title="Join another press day" />
      </>
    );
  }
  const lostConnection = lost && (
    <p role="alert" className="error">
      Lost connection. Scan the new code on the shared screen, then rejoin with your name and code{" "}
      {state.rejoin_code}.
    </p>
  );
  const footer = (
    <>
      <p className="hint rejoin-code">Rejoin code: {state.rejoin_code}</p>
      <button type="button" className="pill pill-secondary" onClick={onJoinAnother}>
        Join a different press day
      </button>
    </>
  );
  const alert = error && (
    <p role="alert" className="error">
      {error}
    </p>
  );
  if (state.phase.code === "02") {
    return (
      <>
        {lostConnection}
        <p className="kicker">{state.decision_name}</p>
        <h1 className="screen-title">You're in, {state.name}</h1>
        <p className="story">{state.story}</p>
        {alert}
        <Confidence
          decisionName={state.decision_name}
          sealed={state.confidence_sealed}
          onSeal={(confidence) => act(() => sealConfidence(confidence))}
        />
        <p className="hint">Waiting for the facilitator.</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "03") {
    return (
      <>
        {lostConnection}
        <h1 className="failure-headline">{failureHeadline(state.decision_name)}</h1>
        <p className="hint">Listen to the facilitator</p>
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "04") {
    return (
      <>
        {lostConnection}
        {alert}
        <OffTheRecord state={state} act={act} />
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "05") {
    return (
      <>
        {lostConnection}
        <p className="kicker">
          Phase {state.phase.code} · {state.phase.name}
        </p>
        {alert}
        <OnTheRecord state={state} act={act} />
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "06b") {
    return (
      <>
        {lostConnection}
        <p className="kicker">
          Phase {state.phase.code} · {state.phase.name}
        </p>
        {alert}
        {state.question ? (
          // Keyed, so the next question starts with an empty answer.
          <Question key={state.question.id} question={state.question} act={act} />
        ) : (
          <p className="paper">The facilitator is putting the pieces together.</p>
        )}
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "07" && state.vote) {
    return (
      <>
        {lostConnection}
        <p className="kicker">
          Phase {state.phase.code} · {state.phase.name}
        </p>
        {alert}
        <PhoneVote vote={state.vote} onVote={(votes) => act(() => castVotes(votes))} />
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "08" && state.correction) {
    return (
      <>
        {lostConnection}
        <p className="kicker">
          Phase {state.phase.code} · {state.phase.name}
        </p>
        <p className="kicker">Follow along</p>
        <WorkingItem correction={state.correction} />
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  if (state.phase.code === "10" && state.closing) {
    return (
      <>
        {lostConnection}
        <p className="kicker">
          Phase {state.phase.code} · {state.phase.name}
        </p>
        {alert}
        <ClosingQuestions state={state} closing={state.closing} act={act} />
        <p className="signed-in">Joined as {state.name}</p>
        {footer}
      </>
    );
  }
  return (
    <>
      {lostConnection}
      <p className="kicker">Phase {state.phase.code}</p>
      <h1 className="screen-title">{state.phase.name}</h1>
      {/* A refusal that came as the phase moved on, such as an answer after the board was fixed. */}
      {alert}
      <p className="signed-in">Joined as {state.name}</p>
      {footer}
    </>
  );
}

export function Phone() {
  // undefined while checking whether this browser has already joined; null when it hasn't.
  const [joined, setJoined] = useState<PhoneState | null>();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    primeCsrf()
      .then(phoneState)
      .then((state) => {
        // A link to another press day's code offers the join form, not the place this browser had.
        const code = linkCode().trim().toUpperCase();
        const elsewhere = !state.removed && !state.moved && code && code !== state.join_code;
        setJoined(elsewhere ? null : state);
      })
      .catch((e: Error) => (e instanceof ApiError && e.status === 404 ? setJoined(null) : setError(e.message)));
  }, []);

  return (
    <main className="page page-narrow">
      <Masthead />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {joined === null && <JoinForm onJoined={setJoined} title="Join the press day" />}
      {/* Keyed by press day, so joining another starts its polling afresh. */}
      {joined && (
        <Joined
          key={joined.removed ? "removed" : joined.moved ? "moved" : joined.join_code}
          initial={joined}
          onJoined={setJoined}
          onJoinAnother={() => setJoined(null)}
        />
      )}
    </main>
  );
}
