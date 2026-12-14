export interface Step {
  label: string;
  state?: "done" | "now" | "later";
}

export interface StepTrackProps {
  steps: Step[];
  label?: string;
  className?: string;
}

/** The owner's journey across the top of a page: done steps ticked, the current one in accent. */
export function StepTrack({
  steps,
  label = "Your journey",
  className,
}: StepTrackProps) {
  return (
    <nav
      aria-label={label}
      className={["ae-steps-scroll", className].filter(Boolean).join(" ")}
    >
      <ol className="ae-steps">
        {steps.map(({ label: name, state = "later" }, i) => (
          <li
            key={name}
            className={`ae-step ae-step-${state}`}
            aria-current={state === "now" ? "step" : undefined}
          >
            <span
              className="ae-step-num"
              aria-hidden={state === "done" ? undefined : true}
            >
              {state === "done" ? "✓" : String(i + 1).padStart(2, "0")}
            </span>
            <span className="ae-step-label">{name}</span>
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** The owner's eleven steps, from the pitch to the next editions. */
export const OWNER_STEPS = [
  "Pitch",
  "Decision",
  "Account",
  "Room",
  "Roles",
  "Facilitator",
  "Schedule",
  "Proofs",
  "Press day",
  "Send",
  "Next editions",
];

/** The owner's steps with the one at `current` (0-based) as now, the ones before it done. */
export function ownerSteps(current: number): Step[] {
  return OWNER_STEPS.map((label, i) => ({
    label,
    state: i < current ? "done" : i === current ? "now" : "later",
  }));
}
