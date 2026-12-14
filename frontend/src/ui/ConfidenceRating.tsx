/** The word for a confidence, in percent. */
export function confidenceWord(percent: number): string {
  if (percent <= 20) return "Very unlikely";
  if (percent <= 40) return "Doubtful";
  if (percent <= 60) return "Toss-up";
  if (percent <= 80) return "Likely";
  return "Near certain";
}

/** Where the confidence slider starts, so it suggests no answer. */
export const CONFIDENCE_START = 50;

interface ConfidenceRatingProps {
  id: string;
  label: string;
  value: number;
  onChange: (value: number) => void;
}

/** A 0-100% confidence, in steps of 5, with its figure and word above it. */
export function ConfidenceRating({ id, label, value, onChange }: ConfidenceRatingProps) {
  const word = confidenceWord(value);
  return (
    <div className="ae-confidence">
      <label htmlFor={id} className="ae-confidence-question">
        {label}
      </label>
      <p className="ae-confidence-readout">
        <span className="ae-confidence-figure">
          {value}
          <small>%</small>
        </span>
        <span className="ae-confidence-word">{word}</span>
      </p>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={5}
        value={value}
        aria-valuetext={`${value} percent, ${word}`}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <p className="ae-scale-ends" aria-hidden="true">
        <span>Very unlikely</span>
        <span>Toss-up</span>
        <span>Near certain</span>
      </p>
    </div>
  );
}
