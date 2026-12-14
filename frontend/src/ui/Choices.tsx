import type { ReactNode } from "react";

export interface Choice<T> {
  value: T;
  label: ReactNode;
  /** Names the choice when its label alone doesn't, such as a bare number. */
  ariaLabel?: string;
}

interface ChoicesProps<T> {
  choices: Choice<T>[];
  /** The chosen value; undefined while nothing is chosen. */
  value: T | undefined;
  /** Called with a choice other than the current one. */
  onChange: (value: T) => void;
  /** The group's name, or the id of the element that names it. */
  label?: string;
  labelledBy?: string;
  /** Equal-width pills in one row, for a short scale such as 1-5. */
  compact?: boolean;
  className?: string;
}

/** One choice from a few, as a row of pill radios; the chosen one is filled ink. */
export function Choices<T>({ choices, value, onChange, label, labelledBy, compact, className }: ChoicesProps<T>) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-labelledby={labelledBy}
      className={["ae-choices", compact && "ae-choices-compact", className].filter(Boolean).join(" ")}
    >
      {choices.map((choice) => (
        <button
          key={String(choice.value)}
          type="button"
          role="radio"
          aria-checked={choice.value === value}
          aria-label={choice.ariaLabel}
          onClick={() => {
            if (choice.value !== value) onChange(choice.value);
          }}
        >
          {choice.label}
        </button>
      ))}
    </div>
  );
}
