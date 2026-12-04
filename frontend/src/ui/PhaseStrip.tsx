export interface Phase {
  label: string;
  /** The phase's code, e.g. "04". */
  num: string;
  /** skipped: a phase this press day leaves out, struck through. */
  state?: "done" | "now" | "later" | "skipped";
}

export interface PhaseStripProps {
  phases: Phase[];
  label?: string;
  className?: string;
}

/** The press-day phases across the top of the console. */
export function PhaseStrip({ phases, label = "Phases", className }: PhaseStripProps) {
  return (
    <ol className={["ae-phases", className].filter(Boolean).join(" ")} aria-label={label}>
      {phases.map(({ label: name, num, state = "later" }) => (
        <li key={num} className={`ae-phase-${state}`} aria-current={state === "now" ? "step" : undefined}>
          <span className="ae-phase-num">{num}</span>
          <span className="ae-phase-label">
            {state === "done" && "✓ "}
            {name}
          </span>
        </li>
      ))}
    </ol>
  );
}
