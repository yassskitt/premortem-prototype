import { formatCountdown } from "../headline";

export interface WritingBarProps {
  /** The whole writing time, in seconds. */
  writingSeconds: number;
  /** The seconds left when the prompt appears: the length of the prompt part. */
  promptAt: number;
  secondsLeft: number;
  /** console labels each part inside it and marks the times under it; screen labels each part
   * under it and ticks the finished ones. */
  variant: "console" | "screen";
}

/** Off the record's writing time in its two parts, open then the prompt, filled as it passes. */
export function WritingBar({ writingSeconds, promptAt, secondsLeft, variant }: WritingBarProps) {
  const open = writingSeconds - promptAt;
  const elapsed = Math.min(writingSeconds, Math.max(0, writingSeconds - secondsLeft));
  const sent = secondsLeft <= promptAt;
  const parts = [
    { name: "Open", length: open, spent: Math.min(elapsed, open), done: sent },
    { name: "Prompt", length: promptAt, spent: Math.max(0, elapsed - open), done: secondsLeft <= 0 },
  ];
  return (
    <div className={`ae-writing-bar ae-writing-bar-${variant}`}>
      <div className="ae-writing-parts">
        {parts.map((part) => (
          <div key={part.name} className="ae-writing-part" style={{ flexGrow: part.length }}>
            <span className="ae-writing-track" aria-hidden="true">
              <span style={{ width: `${part.length ? (part.spent / part.length) * 100 : 100}%` }} />
            </span>
            <span className="ae-writing-label">
              {part.name} · {formatCountdown(part.length)}
              {variant === "screen" && part.done && " ✓"}
            </span>
          </div>
        ))}
      </div>
      {variant === "console" && (
        <p className="ae-writing-scale">
          <span>0:00</span>
          {sent && <span>{formatCountdown(open)} prompt sent ✓</span>}
          <span>{formatCountdown(writingSeconds)}</span>
        </p>
      )}
    </div>
  );
}
