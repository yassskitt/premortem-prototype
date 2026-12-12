import { formatCountdown } from "../headline";

export interface PhaseTimerProps {
  /** Seconds left; below zero is over budget, shown as "+m:ss". */
  secondsLeft: number;
  /** The phase's budget in seconds; draws the bar of time spent. */
  budget?: number;
  /** lg for the shared screen. */
  size?: "md" | "lg";
  className?: string;
}

/** Time left in the phase, in m:ss, or the overrun as +m:ss. */
export function PhaseTimer({ secondsLeft, budget, size = "md", className }: PhaseTimerProps) {
  const over = secondsLeft < 0;
  const spent = budget ? Math.min(1, Math.max(0, (budget - secondsLeft) / budget)) : 0;
  return (
    <div
      className={["ae-timer", size === "lg" && "ae-timer-lg", over && "ae-timer-over", className]
        .filter(Boolean)
        .join(" ")}
      role="timer"
      aria-label={over ? "Over budget" : "Time left"}
    >
      <span className="ae-timer-value">
        {over ? `+${formatCountdown(-secondsLeft)}` : formatCountdown(secondsLeft)}
      </span>
      {budget !== undefined && (
        <span className="ae-timer-bar" aria-hidden="true">
          <span style={{ width: `${spent * 100}%` }} />
        </span>
      )}
    </div>
  );
}
