import type { ReactNode } from "react";

export interface KickerProps {
  tone?: "accent" | "dim" | "ink";
  children?: ReactNode;
  className?: string;
}

/** The uppercase label above a title or a column. */
export function Kicker({ tone = "accent", children, className }: KickerProps) {
  return (
    <p className={["ae-kicker", tone !== "accent" && `ae-kicker-${tone}`, className].filter(Boolean).join(" ")}>
      {children}
    </p>
  );
}
