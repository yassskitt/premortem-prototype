import { SUCCESS_LOOKS_LIKE } from "./copy";
import { Kicker } from "./Kicker";

export interface SuccessLineProps {
  /** What success looks like, as the owner wrote it. */
  children: string;
  /** dim in the room's 02 views, where the line reads as story; ink on the owner's draft. */
  tone?: "dim" | "ink";
}

/** The press day's success line under its kicker. */
export function SuccessLine({ children, tone = "dim" }: SuccessLineProps) {
  return (
    <>
      <Kicker tone={tone}>{SUCCESS_LOOKS_LIKE}</Kicker>
      <p className={tone === "dim" ? "story" : undefined}>{children}</p>
    </>
  );
}
