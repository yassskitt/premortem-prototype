import { type ReactNode, useState } from "react";

import { type Owner, primeCsrf, signOut } from "./api";
import { goTo } from "./navigate";
import { Button, PersonRow } from "./ui";

/** The name an owner is shown by: the one they gave, else their username. */
export function ownerName(owner: Owner): string {
  return owner.name ?? owner.username ?? "";
}

async function signOutAndLeave(): Promise<void> {
  await primeCsrf();
  await signOut();
  goTo("/");
}

/** The site bar for a signed-in owner: where they are, and who they are with a way to sign out.
 * `home`, when given, adds a "Home" link to it. */
export function OwnerBar({ owner, home, children }: { owner: Owner; home?: string; children: ReactNode }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <header className="site-bar">
      <span>
        Pre-Mortem <span className="site-dim">{children}</span>
      </span>
      <span className="site-nav">
        {home && (
          <a href={home} className="site-link site-ink">
            Home
          </a>
        )}
        {owner.facilitator && (
          <a href="/console/" className="site-link site-ink">
            Console
          </a>
        )}
        <span className="owner-who">
          <PersonRow name={ownerName(owner)} role="Owner" />
          <Button variant="link" onClick={() => signOutAndLeave().catch((e: Error) => setError(e.message))}>
            Sign out
          </Button>
        </span>
      </span>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </header>
  );
}
