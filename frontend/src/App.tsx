import { type FormEvent, type ReactElement, useEffect, useState } from "react";

import { Account } from "./Account";
import { primeCsrf, signIn, signOut, whoIsSignedIn } from "./api";
import { PressDayConsole, PressDayList } from "./Console";
import { Debrief } from "./Debrief";
import { DemoWindow } from "./DemoWindow";
import { FollowUps } from "./FollowUps";
import { EditionDay } from "./EditionDay";
import { FollowUpEdition } from "./FollowUpEdition";
import { GoNoGo } from "./GoNoGo";
import { Facilitating } from "./Facilitating";
import { Invite } from "./Invite";
import { OwnerSignIn } from "./OwnerSignIn";
import { Phone } from "./Phone";
import { Pledge } from "./Pledge";
import { Practice } from "./Practice";
import { Proofs } from "./Proofs";
import { Roles } from "./Roles";
import { Room } from "./Room";
import { Home } from "./Home";
import { HowSteps } from "./HowSteps";
import { HowItWorks, Pitch } from "./Pitch";
import { Schedule } from "./Schedule";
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

type Page = (match: RegExpMatchArray) => ReactElement;

/** Each address the app knows, in the order they are tried, and the page it shows. */
const ROUTES: [RegExp, Page][] = [
  [/^\/join\/?$/, () => <Phone />],
  [/^\/screen\/([^/]+)\/?$/, (m) => <SharedScreen token={decodeURIComponent(String(m[1]))} />],
  [/^\/console\/?$/, () => <Facilitator />],
  [/^\/demo\/?$/, () => <DemoWindow />],
  [/^\/press-days\/(\d+)\/?$/, () => <Facilitator />],
  [/^\/how-it-works\/?$/, () => <HowItWorks />],
  [/^\/how-it-works\/steps\/?$/, () => <HowSteps />],
  [/^\/story\/?$/, () => <NewStory />],
  [/^\/account\/?$/, () => <Account />],
  [/^\/sign-in\/?$/, () => <OwnerSignIn />],
  [/^\/home\/?$/, () => <Home />],
  [/^\/pre-mortems\/(\d+)\/pledge\/?$/, (m) => <Pledge id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/edit\/?$/, (m) => <EditStory id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/room\/?$/, (m) => <Room id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/roles\/?$/, (m) => <Roles id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/schedule\/?$/, (m) => <Schedule id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/debrief\/?$/, (m) => <Debrief id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/follow-ups\/?$/, (m) => <FollowUps id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/follow-up-edition\/?$/, (m) => <FollowUpEdition id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/go-no-go\/?$/, (m) => <GoNoGo id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/edition-day\/?$/, (m) => <EditionDay id={Number(m[1])} />],
  [/^\/pre-mortems\/(\d+)\/?$/, (m) => <Home id={Number(m[1])} />],
  [/^\/invites\/([^/]+)\/?$/, (m) => <Invite token={decodeURIComponent(String(m[1]))} />],
  [/^\/facilitating\/?$/, () => <Facilitating />],
  [/^\/facilitating\/(\d+)\/practice\/?$/, (m) => <Practice id={Number(m[1])} />],
  [/^\/facilitating\/(\d+)\/proofs\/?$/, (m) => <Proofs id={Number(m[1])} />],
];

/** One app: the owner's pitch at /, the facilitator's console at /console/, the phone at /join/,
 * the room's screen at /screen/<token>/, the owner's story at /story/ and their account at /account/,
 * the demo window at /demo/, a returning owner's sign-in at /sign-in/, the owner's pledge at /pre-mortems/<id>/pledge/, their
 * home at /home/ and /pre-mortems/<id>/, a story's edit at /pre-mortems/<id>/edit/, its room at
 * /pre-mortems/<id>/room/, its roles at /pre-mortems/<id>/roles/, its schedule at
 * /pre-mortems/<id>/schedule/, their debrief at /pre-mortems/<id>/debrief/, their follow-ups at /pre-mortems/<id>/follow-ups/, their check-ins at
 * /pre-mortems/<id>/follow-up-edition/ and /pre-mortems/<id>/go-no-go/, their edition day at
 * /pre-mortems/<id>/edition-day/, the facilitator's
 * invite at /invites/<token>/, their home at /facilitating/, their practice run at /facilitating/<id>/practice/ and their proofs at
 * /facilitating/<id>/proofs/. Any address
 * the app doesn't know shows the pitch. */
export function App() {
  const path = window.location.pathname;
  for (const [pattern, page] of ROUTES) {
    const match = path.match(pattern);
    if (match) return page(match);
  }
  return <Pitch />;
}
