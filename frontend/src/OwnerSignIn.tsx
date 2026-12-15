import { type FormEvent, useEffect, useState } from "react";

import { ApiError, listPreMortems, primeCsrf, signedInOwner, signIn } from "./api";
import { listFacilitating } from "./facilitatingApi";
import { goTo } from "./navigate";
import { Button, Field, Masthead } from "./ui";

const WRONG_DETAILS = "Email or password is wrong.";

/** Owners' usernames are their lowercased emails; anything else (a facilitator's username) is
 * sent as typed. */
function usernameFrom(typed: string): string {
  const trimmed = typed.trim();
  return trimmed.includes("@") ? trimmed.toLowerCase() : trimmed;
}

/** Home for an account with pre-mortems, else the sessions it facilitates by invite, else the
 * facilitator's console. */
async function goOn(): Promise<void> {
  const [preMortems, facilitated] = await Promise.all([listPreMortems(), listFacilitating()]);
  if (preMortems.length > 0) goTo("/home/");
  else goTo(facilitated.length > 0 ? "/facilitating/" : "/console/");
}

/** A returning owner, or a facilitator, signs in and is taken on to their pre-mortems. */
export function OwnerSignIn() {
  // undefined until the first check returns, so the form doesn't flash up for someone signed in.
  const [signedIn, setSignedIn] = useState<boolean | undefined>(undefined);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    signedInOwner().then(
      ({ username }) => {
        setSignedIn(username !== null);
        if (username !== null) goOn().catch((e: Error) => setError(e.message));
      },
      (e: Error) => {
        setSignedIn(false);
        setError(e.message);
      },
    );
  }, []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      await signIn(usernameFrom(email), password);
    } catch (e) {
      const wrong = e instanceof ApiError && (e.status === 400 || e.status === 401);
      setPassword("");
      setError(wrong ? WRONG_DETAILS : (e as Error).message);
      setBusy(false);
      return;
    }
    try {
      await goOn();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  if (signedIn === undefined) return null;

  const alert = error && (
    <p role="alert" className="error">
      {error}
    </p>
  );
  if (signedIn) {
    return (
      <main className="signin">
        <Masthead />
        {alert}
      </main>
    );
  }

  return (
    <main className="signin">
      <Masthead />
      <form className="signin-form" aria-labelledby="signin-title" onSubmit={onSubmit}>
        <h1 id="signin-title" className="signin-title">
          Welcome back.
        </h1>
        <p className="signin-lede">
          For owners and facilitators. Contributing to a session? Use your facilitator's code.
        </p>
        {alert}
        <Field
          label="Work email"
          type="text"
          inputMode="email"
          autoComplete="username"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Field
          label="Password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <Button variant="primary" arrow type="submit" disabled={busy}>
          Sign in
        </Button>
      </form>
      <p className="signin-new">
        New here? <a href="/story/">Test a decision first</a>. You'll create an account after.
      </p>
    </main>
  );
}
