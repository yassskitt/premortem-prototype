import { type FormEvent, useEffect, useState } from "react";

import { primeCsrf, signIn, signOut, whoIsSignedIn } from "./api";
import { PressDayConsole, PressDayList } from "./Console";
import { Masthead } from "./Masthead";
import { Phone } from "./Phone";
import { SharedScreen } from "./SharedScreen";

function SignIn({ onSignedIn }: { onSignedIn: (username: string | null) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      onSignedIn(await signIn(username, password));
    } catch (e) {
      setPassword("");
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <p className="kicker">Facilitator console</p>
      <h1 className="screen-title">Sign in</h1>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <div className="field">
        <label htmlFor="username">Username</label>
        <input
          id="username"
          autoComplete="username"
          value={username}
          onChange={(e) => setUsername(e.target.value)}
        />
      </div>
      <div className="field">
        <label htmlFor="password">Password</label>
        <input
          id="password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>
      <button type="submit" className="pill pill-primary">
        Sign in
      </button>
    </form>
  );
}

function pressDayIn(path: string): number | null {
  const match = path.match(/^\/press-days\/(\d+)\/?$/);
  return match ? Number(match[1]) : null;
}

function Facilitator() {
  // undefined until the first check returns, so neither screen flashes up on a reload.
  const [username, setUsername] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [pressDay, setPressDay] = useState(() => pressDayIn(window.location.pathname));

  useEffect(() => {
    primeCsrf()
      .then(whoIsSignedIn)
      .then(setUsername)
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(() => {
    const onBack = () => setPressDay(pressDayIn(window.location.pathname));
    window.addEventListener("popstate", onBack);
    return () => window.removeEventListener("popstate", onBack);
  }, []);

  function open(id: number | null) {
    window.history.pushState(null, "", id === null ? "/" : `/press-days/${id}/`);
    setPressDay(id);
  }

  async function onSignOut() {
    setError(null);
    try {
      await signOut();
      setUsername(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <main className="page">
      <Masthead />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {username === null && <SignIn onSignedIn={setUsername} />}
      {username && (
        <>
          <div className="status">
            <div>
              <p className="kicker">Facilitator console</p>
              <p className="signed-in">Signed in as {username}</p>
            </div>
            <div className="actions">
              {pressDay !== null && (
                <button type="button" className="pill pill-secondary" onClick={() => open(null)}>
                  All press days
                </button>
              )}
              <button type="button" className="pill pill-secondary" onClick={onSignOut}>
                Sign out
              </button>
            </div>
          </div>
          {pressDay === null ? <PressDayList onOpen={open} /> : <PressDayConsole id={pressDay} />}
        </>
      )}
    </main>
  );
}

/** Three surfaces, one app: the phone at /join/, the room's screen at /screen/<token>/. */
export function App() {
  const path = window.location.pathname;
  if (/^\/join\/?$/.test(path)) return <Phone />;
  const screen = path.match(/^\/screen\/([^/]+)\/?$/);
  if (screen?.[1]) return <SharedScreen token={decodeURIComponent(screen[1])} />;
  return <Facilitator />;
}
