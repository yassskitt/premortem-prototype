import type { ReactNode } from "react";

import { failureHeadline } from "../headline";

export interface HeadlineProps {
  /** The decision's short name, set by the owner. Renders "[name] fails". */
  name: string;
  /** The line under the failure headline. */
  line?: ReactNode;
  /** Corrected edition: the revised headline, set above the struck failure headline. */
  revised?: string;
  /** lg for the shared screen; sm inside a read-aloud script. */
  size?: "sm" | "md" | "lg";
  /** "p" where the headline is read aloud inside a script rather than heading a screen. */
  as?: "h1" | "h2" | "p";
  className?: string;
}

export function Headline({ name, line, revised, size = "md", as: Tag = "h1", className }: HeadlineProps) {
  const classes = ["ae-headline", size !== "md" && `ae-headline-${size}`, className].filter(Boolean).join(" ");
  if (revised !== undefined) {
    return (
      <div className={classes}>
        <Tag className="ae-headline-text ae-headline-revised">{revised}</Tag>
        <p className="ae-headline-text ae-headline-struck">
          <del>{failureHeadline(name)}</del>
        </p>
      </div>
    );
  }
  return (
    <div className={classes}>
      <Tag className="ae-headline-text">{failureHeadline(name)}</Tag>
      {line && <p className="ae-headline-line">{line}</p>}
    </div>
  );
}
