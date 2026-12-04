import { formatCountdown } from "../headline";

export interface PhaseTimerProps {
  /** Seconds left, never below zero. */
  secondsLeft: number;
  /** lg for the shared screen. */
  size?: "md" | "lg";
  className?: string;
}

/** Time left in the phase, in m:ss. */
export function PhaseTimer({ secondsLeft, size = "md", className }: PhaseTimerProps) {
  return (
    <div
      className={["ae-timer", size === "lg" && "ae-timer-lg", className].filter(Boolean).join(" ")}
      role="timer"
      aria-label="Time left"
    >
      <span className="ae-timer-value">{formatCountdown(secondsLeft)}</span>
    </div>
  );
}
