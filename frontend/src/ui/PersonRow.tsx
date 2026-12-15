import type { ReactNode } from "react";

import { Monogram } from "./Monogram";

export interface PersonRowProps {
  name: string;
  /** A second line under the name, in dim. */
  role?: ReactNode;
  /** Marks the person as whoever is looking: "(you)" after the name. */
  you?: boolean;
  /** One tag at the row's end, such as a Chip reading "Owner · goes last". */
  tag?: ReactNode;
  className?: string;
}

/** A person: their initials in a circle, their name, an optional line under it and an optional tag. */
export function PersonRow({ name, role, you, tag, className }: PersonRowProps) {
  return (
    <span className={["ae-person", className].filter(Boolean).join(" ")}>
      <Monogram name={name} />
      <span className="ae-person-text">
        <span className="ae-person-name">{you ? `${name} (you)` : name}</span>
        {role && <span className="ae-person-role">{role}</span>}
      </span>
      {tag && <span className="ae-person-tag">{tag}</span>}
    </span>
  );
}
