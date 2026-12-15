import { type FormEvent, useEffect, useState } from "react";

import { Account } from "./Account";
import { primeCsrf, signIn, signOut, whoIsSignedIn } from "./api";
import { PressDayConsole, PressDayList } from "./Console";
import { OwnerSignIn } from "./OwnerSignIn";
import { Phone } from "./Phone";
import { Pledge } from "./Pledge";
import { Home } from "./Home";
import { HowSteps } from "./HowSteps";
import { HowItWorks, Pitch } from "./Pitch";
import { SharedScreen } from "./SharedScreen";
import { EditStory, NewStory } from "./Story";
import { Button, Field, Kicker, Masthead, Title } from "./ui";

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
      <Kicker>Facilitator console</Kicker>
      <Title>Sign in</Title>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Field
        label="Username"
        id="username"
        autoComplete="username"
        value={username}
        onChange={(e) => setUsername(e.target.value)}
      />
      <Field
        label="Password"
        id="password"
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button variant="primary" type="submit">
        Sign in
      </Button>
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
    window.history.pushState(null, "", id === null ? "/console/" : `/press-days/${id}/`);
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
              <Kicker tone="dim">Facilitator console</Kicker>
              <p className="signed-in">Signed in as {username}</p>
            </div>
            <div className="actions">
              {pressDay !== null && (
                <Button variant="secondary" onClick={() => open(null)}>
                  All press days
                </Button>
              )}
              <Button variant="secondary" onClick={onSignOut}>
                Sign out
              </Button>
            </div>
          </div>
          {pressDay === null ? <PressDayList onOpen={open} /> : <PressDayConsole id={pressDay} />}
        </>
      )}
    </main>
  );
}

/** One app: the owner's pitch at /, the facilitator's console at /console/, the phone at /join/,
 * the room's screen at /screen/<token>/, the owner's story at /story/ and their account at /account/,
 * a returning owner's sign-in at /sign-in/, the owner's pledge at /pre-mortems/<id>/pledge/, their
 * home at /home/ and /pre-mortems/<id>/, and a story's edit at /pre-mortems/<id>/edit/. Any address
 * the app doesn't know shows the pitch. */
export function App() {
  const path = window.location.pathname;
  if (/^\/join\/?$/.test(path)) return <Phone />;
  const screen = path.match(/^\/screen\/([^/]+)\/?$/);
  if (screen?.[1]) return <SharedScreen token={decodeURIComponent(screen[1])} />;
  if (/^\/console\/?$/.test(path) || pressDayIn(path) !== null) return <Facilitator />;
  if (/^\/how-it-works\/?$/.test(path)) return <HowItWorks />;
  if (/^\/how-it-works\/steps\/?$/.test(path)) return <HowSteps />;
  if (/^\/story\/?$/.test(path)) return <NewStory />;
  if (/^\/account\/?$/.test(path)) return <Account />;
  if (/^\/sign-in\/?$/.test(path)) return <OwnerSignIn />;
  if (/^\/home\/?$/.test(path)) return <Home />;
  const pledge = path.match(/^\/pre-mortems\/(\d+)\/pledge\/?$/);
  if (pledge?.[1]) return <Pledge id={Number(pledge[1])} />;
  const edit = path.match(/^\/pre-mortems\/(\d+)\/edit\/?$/);
  if (edit?.[1]) return <EditStory id={Number(edit[1])} />;
  const preMortem = path.match(/^\/pre-mortems\/(\d+)\/?$/);
  if (preMortem?.[1]) return <Home id={Number(preMortem[1])} />;
  return <Pitch />;
}
