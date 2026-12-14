import type { ReactNode } from "react";

import { Chip } from "./Chip";

export type CheckLevel = "needed" | "hold" | "acked" | "note" | "clear" | "wait";

export interface CheckRowProps {
  level: CheckLevel;
  title: ReactNode;
  hint?: ReactNode;
  /** A Button on the row, e.g. fix "Add it" for Needed, secondary for Hold. */
  action?: ReactNode;
  /** The check's id, e.g. D5, C3, L4. */
  checkId?: string;
  /** A banner under the phase track: every level sits in the paper box, and Needed gets an accent top rule. */
  banner?: boolean;
  children?: ReactNode;
  className?: string;
}

/** One readiness or live check. Open rows (Needed, Hold) stand out in a paper box; the rest sit on a rule. */
export function CheckRow({ level, title, hint, action, checkId, banner, children, className }: CheckRowProps) {
  const open = level === "needed" || level === "hold";
  const classes = [
    "ae-check",
    `ae-check-${level}`,
    (open || banner) && "ae-check-boxed",
    banner && "ae-check-banner",
    className,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <div className={classes}>
      <Chip level={level} />
      <div className="ae-check-body">
        <p className="ae-check-title">{title}</p>
        {hint && <p className="ae-check-hint">{hint}</p>}
        {children}
      </div>
      {action && <div className="ae-check-action">{action}</div>}
      {checkId && <span className="ae-check-id">{checkId}</span>}
    </div>
  );
}
