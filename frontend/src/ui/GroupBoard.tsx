import type { ReactNode } from "react";

export interface GroupBoardProps {
  label?: string;
  /** Groups. */
  children: ReactNode;
  /** lg for the shared screen. */
  size?: "md" | "lg";
  className?: string;
}

/** Putting it together: the groups side by side, between column rules. */
export function GroupBoard({ label = "Board", children, size = "md", className }: GroupBoardProps) {
  return (
    <ol className={["ae-board", size === "lg" && "ae-board-lg", className].filter(Boolean).join(" ")} aria-label={label}>
      {children}
    </ol>
  );
}

export interface GroupProps {
  /** The group's name, as the pieces list's label. */
  name: string;
  /** The head; defaults to the name. The console puts its retitle form here. */
  head?: ReactNode;
  /** Sits above the head, e.g. the console's select box. */
  before?: ReactNode;
  /** Pieces, one list item each. */
  children: ReactNode;
}

export function Group({ name, head, before, children }: GroupProps) {
  return (
    <li className="ae-group">
      {before}
      <div className="ae-group-head">{head ?? <h2 className="ae-group-name">{name}</h2>}</div>
      <ol className="ae-group-pieces" aria-label={`Pieces: ${name}`}>
        {children}
      </ol>
    </li>
  );
}
