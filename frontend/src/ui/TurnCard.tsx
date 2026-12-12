import type { ReactNode } from "react";

import { Kicker } from "./Kicker";
import { Monogram } from "./Monogram";

export interface TurnCardProps {
  /** Who is on the record now. */
  name: string;
  /** The label above the name; each surface sets its own. */
  kicker?: string;
  /** The heading, when it says more than the name, e.g. "Ben is speaking". */
  title?: ReactNode;
  /** The piece they shared; omit while they choose or once they pass. */
  text?: string;
  /** The line shown in place of a piece, e.g. "Choosing a note…". */
  status?: ReactNode;
  /** lg for the shared screen. */
  size?: "md" | "lg";
  /** Actions on the turn, e.g. Next speaker. */
  children?: ReactNode;
  className?: string;
}

/** Who is on the record now, and their piece, by name. */
export function TurnCard({ name, kicker = "Speaking", title, text, status, size = "md", children, className }: TurnCardProps) {
  return (
    <section
      className={["ae-turncard", size === "lg" && "ae-turncard-lg", className].filter(Boolean).join(" ")}
      aria-label={`Speaking: ${name}`}
    >
      <Kicker>{kicker}</Kicker>
      <div className="ae-turncard-head">
        <Monogram name={name} />
        <h2 className="ae-turncard-name">{title ?? name}</h2>
      </div>
      {text !== undefined ? (
        <p className="ae-turncard-text">
          <q>{text}</q>
        </p>
      ) : (
        status && <p className="ae-turncard-wait">{status}</p>
      )}
      {children}
    </section>
  );
}
