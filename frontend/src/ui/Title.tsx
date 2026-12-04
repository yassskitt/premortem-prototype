import type { ReactNode } from "react";

import { Kicker } from "./Kicker";

export interface TitleProps {
  as?: "h1" | "h2" | "h3";
  size?: "sm" | "md" | "lg";
  /** The italic second half, at most one per title. */
  turn?: ReactNode;
  kicker?: ReactNode;
  standfirst?: ReactNode;
  id?: string;
  children?: ReactNode;
  className?: string;
}

export function Title({ as: Tag = "h1", size = "md", turn, kicker, standfirst, id, children, className }: TitleProps) {
  const block = Boolean(kicker || standfirst);
  const title = (
    <Tag
      id={id}
      className={["ae-title", size !== "md" && `ae-title-${size}`, !block && className].filter(Boolean).join(" ")}
    >
      {children}
      {turn && (
        <>
          {" "}
          <span className="ae-turn">{turn}</span>
        </>
      )}
    </Tag>
  );
  if (!block) return title;
  return (
    <div className={["ae-titleblock", className].filter(Boolean).join(" ")}>
      {kicker && <Kicker>{kicker}</Kicker>}
      {title}
      {standfirst && <p className="ae-standfirst">{standfirst}</p>}
    </div>
  );
}
