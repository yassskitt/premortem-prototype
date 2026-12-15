import type { ReactNode } from "react";

/** One step on the owner's home: its number, name, how far it has got, and its chips. */
export function StepRow({
  n,
  name,
  detail,
  children,
}: {
  n: string;
  name: ReactNode;
  detail: string;
  children: ReactNode;
}) {
  return (
    <li className="home-step">
      <span className="home-step-num">{n}</span>
      <span className="home-step-name">{name}</span>
      <span className="home-step-detail">{detail}</span>
      <span className="home-step-state">{children}</span>
    </li>
  );
}
