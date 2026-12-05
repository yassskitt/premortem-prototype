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
  /** Makes each done phase a button that calls this with its code. */
  onSelect?: (num: string) => void;
  /** The code of a done phase being looked back at, marked as the page shown. */
  viewing?: string;
}

/** The press-day phases across the top of the console. */
export function PhaseStrip({ phases, label = "Phases", className, onSelect, viewing }: PhaseStripProps) {
  return (
    <ol className={["ae-phases", className].filter(Boolean).join(" ")} aria-label={label}>
      {phases.map(({ label: name, num, state = "later" }) => {
        const content = (
          <>
            <span className="ae-phase-num">{num}</span>
            <span className="ae-phase-label">
              {state === "done" && "✓ "}
              {name}
            </span>
          </>
        );
        const current = state === "now" ? "step" : num === viewing ? "page" : undefined;
        return (
          <li key={num} className={`ae-phase-${state}`} aria-current={current}>
            {onSelect && state === "done" ? (
              <button
                type="button"
                className="ae-phase-select"
                aria-label={`Look back at ${num} ${name}`}
                onClick={() => onSelect(num)}
              >
                {content}
              </button>
            ) : (
              content
            )}
          </li>
        );
      })}
    </ol>
  );
}
