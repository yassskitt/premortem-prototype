import type { ReactNode } from "react";

import { PersonRow } from "./ui";

/** The site bar on the facilitator's pages: where they are, and who they are, with anything the
 * page shows beside them. */
export function FacilitatorBar({
  name,
  role = "Facilitator",
  aside,
  children,
}: {
  name: string;
  role?: string;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <header className="site-bar">
      <span>
        Pre-Mortem <span className="site-dim">{children}</span>
      </span>
      <span className="site-nav">
        {aside}
        <PersonRow name={name} role={role} />
      </span>
    </header>
  );
}
