import { type ReactNode, useEffect, useState } from "react";

import { ApiError, type Owner, signedInOwner } from "./api";
import { type Debrief, getDebrief } from "./debriefApi";
import { goTo } from "./navigate";
import { OwnerBar } from "./OwnerBar";
import { Button } from "./ui";

const SIGN_IN = "/sign-in/";

type Loaded =
  | { state: "loading" }
  | { state: "refused"; owner: Owner; message: string }
  | { state: "ready"; owner: Owner; debrief: Debrief };

async function load(id: number): Promise<Loaded> {
  const owner = await signedInOwner();
  try {
    return { state: "ready", owner, debrief: await getDebrief(id) };
  } catch (e) {
    if (e instanceof ApiError && (e.status === 404 || e.status === 409)) {
      return { state: "refused", owner, message: e.message };
    }
    throw e;
  }
}

/** An owner's page built on the debrief of their printed press day: the site bar, then the page
 * once the debrief loads, or why it can't with the way home. Signed out goes to sign in. */
export function OwnerDebriefShell({
  id,
  bar,
  above,
  children,
}: {
  id: number;
  /** What the site bar says of where the owner is. */
  bar: ReactNode;
  /** A line under the site bar, shown while loading too. */
  above?: ReactNode;
  children: (debrief: Debrief) => ReactNode;
}) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    load(id).then(
      (result) => {
        if (live) setLoaded(result);
      },
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) goTo(SIGN_IN);
        else setError((e as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);

  return (
    <div className="site">
      {loaded.state !== "loading" && (
        <OwnerBar owner={loaded.owner} home={`/pre-mortems/${id}/`}>
          {bar}
        </OwnerBar>
      )}
      {above}
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loaded.state === "refused" && (
        <main className="debrief">
          <p role="alert">{loaded.message}</p>
          <Button variant="link" href={`/pre-mortems/${id}/`}>
            Back to your home
          </Button>
        </main>
      )}
      {loaded.state === "ready" && children(loaded.debrief)}
    </div>
  );
}
