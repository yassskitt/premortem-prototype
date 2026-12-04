import { type FormEvent, useEffect, useState } from "react";

import { ApiError, type PhoneState, join, phoneState, primeCsrf } from "./api";
import { Masthead } from "./Masthead";
import { usePoll } from "./poll";

function JoinForm({ onJoined }: { onJoined: (state: PhoneState) => void }) {
  const [code, setCode] = useState(() => new URLSearchParams(window.location.search).get("code") ?? "");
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
      <h1 className="screen-title">Join the press day</h1>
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

function Joined({ initial }: { initial: PhoneState }) {
  const { data } = usePoll(phoneState);
  const state = data ?? initial;

  if (state.removed) {
    return <h1 className="screen-title">The facilitator removed you from this press day.</h1>;
  }
  if (state.phase.code === "02") {
    return (
      <>
        <p className="kicker">{state.decision_name}</p>
        <h1 className="screen-title">You're in, {state.name}</h1>
        <p className="story">{state.story}</p>
        <p className="hint">Waiting for the facilitator.</p>
      </>
    );
  }
  return (
    <>
      <p className="kicker">Phase {state.phase.code}</p>
      <h1 className="screen-title">{state.phase.name}</h1>
      <p className="signed-in">Joined as {state.name}</p>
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
      .then(setJoined)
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
      {joined === null && <JoinForm onJoined={setJoined} />}
      {joined && <Joined initial={joined} />}
    </main>
  );
}
