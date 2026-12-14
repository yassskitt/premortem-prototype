import type { ReactNode } from "react";

import { Monogram } from "./Monogram";

export interface PersonRowProps {
  name: string;
  /** A second line under the name, in dim. */
  role?: ReactNode;
  className?: string;
}

/** A person: their initials in a circle, their name, and an optional line under it. */
export function PersonRow({ name, role, className }: PersonRowProps) {
  return (
    <span className={["ae-person", className].filter(Boolean).join(" ")}>
      <Monogram name={name} />
      <span className="ae-person-text">
        <span className="ae-person-name">{name}</span>
        {role && <span className="ae-person-role">{role}</span>}
      </span>
    </span>
  );
}
