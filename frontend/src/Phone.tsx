import { type FormEvent, useEffect, useState } from "react";

import { ApiError, type PhoneState, join, phoneState, primeCsrf } from "./api";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";

/** The code in a join link (/join/?code=...), or "". */
function linkCode(): string {
  return new URLSearchParams(window.location.search).get("code") ?? "";
}

function JoinForm({ onJoined, title }: { onJoined: (state: PhoneState) => void; title: string }) {
  const [code, setCode] = useState(linkCode);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      onJoined(await join(code, name));
    } catch (e) {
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
      <button type="submit" className="pill pill-primary">
        Join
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
  const { data } = usePoll(phoneState);
  const state = data ?? initial;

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
  const joinAnother = (
    <button type="button" className="pill pill-secondary" onClick={onJoinAnother}>
      Join a different press day
    </button>
  );
  if (state.phase.code === "02") {
    return (
      <>
        <p className="kicker">{state.decision_name}</p>
        <h1 className="screen-title">You're in, {state.name}</h1>
        <p className="story">{state.story}</p>
        <p className="hint">Waiting for the facilitator.</p>
        {joinAnother}
      </>
    );
  }
  return (
    <>
      <p className="kicker">Phase {state.phase.code}</p>
      <h1 className="screen-title">{state.phase.name}</h1>
      <p className="signed-in">Joined as {state.name}</p>
      {joinAnother}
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
        setJoined(!state.removed && code && code !== state.join_code ? null : state);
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
          key={joined.removed ? "removed" : joined.join_code}
          initial={joined}
          onJoined={setJoined}
          onJoinAnother={() => setJoined(null)}
        />
      )}
    </main>
  );
}
