import type { ReactNode } from "react";

import { PersonRow } from "./ui";

/** The site bar on the facilitator's pages: where they are, and who they are. */
export function FacilitatorBar({ name, children }: { name: string; children: ReactNode }) {
  return (
    <header className="site-bar">
      <span>
        Pre-Mortem <span className="site-dim">{children}</span>
      </span>
      <span className="site-nav">
        <PersonRow name={name} role="Facilitator" />
      </span>
    </header>
  );
}
