import { type FormEvent, useEffect, useState } from "react";

import { primeCsrf, signIn, signOut, whoIsSignedIn } from "./api";
import { Tasks } from "./Tasks";

function Masthead() {
  return (
    <header className="masthead">
      <p className="masthead-name">The Advance Edition</p>
    </header>
  );
}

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

function Console({ username, onSignOut }: { username: string; onSignOut: () => void }) {
  return (
    <>
      <div className="status">
        <div>
          <p className="kicker">Facilitator console</p>
          <p className="signed-in">Signed in as {username}</p>
        </div>
        <button type="button" className="pill pill-secondary" onClick={onSignOut}>
          Sign out
        </button>
      </div>
      <Tasks />
    </>
  );
}

export function App() {
  // undefined until the first check returns, so neither screen flashes up on a reload.
  const [username, setUsername] = useState<string | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    primeCsrf()
      .then(whoIsSignedIn)
      .then(setUsername)
      .catch((e: Error) => setError(e.message));
  }, []);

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
      {username && <Console username={username} onSignOut={onSignOut} />}
    </main>
  );
}
