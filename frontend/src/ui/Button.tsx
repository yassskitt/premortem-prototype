import type { AnchorHTMLAttributes, ButtonHTMLAttributes } from "react";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary: the one accent next action per screen · solid: ink, in place · secondary: ink outline · fix: accent outline on a check row · link: underlined text */
  variant?: "primary" | "solid" | "secondary" | "fix" | "link";
  /** Full width, for phones. */
  block?: boolean;
  /** Appends a → after the label, for a primary next action. */
  arrow?: boolean;
  /** Renders an <a> instead of a <button>. */
  href?: string;
}

export function Button({ variant = "secondary", block, arrow, href, className, children, ...rest }: ButtonProps) {
  const classes = ["ae-btn", `ae-btn-${variant}`, block && "ae-btn-block", className].filter(Boolean).join(" ");
  const label = (
    <>
      {children}
      {arrow && <span aria-hidden="true">→</span>}
    </>
  );
  if (href !== undefined) {
    return (
      <a href={href} className={classes} {...(rest as AnchorHTMLAttributes<HTMLAnchorElement>)}>
        {label}
      </a>
    );
  }
  return (
    <button type="button" className={classes} {...rest}>
      {label}
    </button>
  );
}
