import { type FormEvent, useEffect, useState } from "react";

import {
  ApiError,
  type JoinedPhoneState,
  type Note,
  type PhoneState,
  addNote,
  deleteNote,
  editNote,
  join,
  phoneState,
  primeCsrf,
  sealConfidence,
} from "./api";
import { PROMPT_AT_SECONDS_LEFT, WRITING_PROMPT, failureHeadline, formatCountdown } from "./headline";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";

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

function Confidence({ state, act }: { state: JoinedPhoneState; act: Act }) {
  const [choice, setChoice] = useState<number>();

  if (state.confidence_sealed) {
    return <p className="paper">Sealed</p>;
  }
  return (
    <form
      className="paper"
      onSubmit={(event) => {
        event.preventDefault();
        if (choice !== undefined) void act(() => sealConfidence(choice));
      }}
    >
      <fieldset className="scale">
        <legend>How confident are you that {state.decision_name} will succeed?</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n}>
            <input type="radio" name="confidence" value={n} checked={choice === n} onChange={() => setChoice(n)} />
            {n}
            {n === 1 && " Not at all"}
            {n === 5 && " Very"}
          </label>
        ))}
      </fieldset>
      <p className="hint">Nobody sees your number. The room sees only the total.</p>
      <button type="submit" className="pill pill-primary" disabled={choice === undefined}>
        Seal my answer
      </button>
    </form>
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
      {open && secondsLeft <= PROMPT_AT_SECONDS_LEFT && <p className="prompt">{WRITING_PROMPT}</p>}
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
      <p className="paper off-the-record">Unshared notes are deleted after the sharing round. Only the count is kept.</p>
    </>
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
        <Confidence state={state} act={act} />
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
  return (
    <>
      {lostConnection}
      <p className="kicker">Phase {state.phase.code}</p>
      <h1 className="screen-title">{state.phase.name}</h1>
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
