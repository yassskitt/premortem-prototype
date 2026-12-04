export interface VoteStepperProps {
  items: { id: number; name: string }[];
  /** Votes placed so far, by item id. */
  votes: Record<number, number>;
  onChange: (votes: Record<number, number>) => void;
  /** Votes to place in all. */
  total: number;
  /** At most this many on one item. */
  perItemMax: number;
  className?: string;
}

function votesWord(n: number): string {
  return n === 1 ? "1 vote" : `${n} votes`;
}

/** The phone's private votes: a stepper per item, within the total and the per-item cap. */
export function VoteStepper({ items, votes, onChange, total, perItemMax, className }: VoteStepperProps) {
  const left = total - Object.values(votes).reduce((a, b) => a + b, 0);
  const change = (id: number, by: number) => onChange({ ...votes, [id]: (votes[id] ?? 0) + by });
  return (
    <div className={["ae-stepper", className].filter(Boolean).join(" ")}>
      <ol className="ae-stepper-rows" aria-label="Items">
        {items.map((item) => {
          const n = votes[item.id] ?? 0;
          return (
            <li key={item.id} className="ae-stepper-row">
              <span className="ae-stepper-name">{item.name}</span>
              <button
                type="button"
                className="ae-stepper-btn"
                aria-label={`Take a vote from ${item.name}`}
                disabled={n === 0}
                onClick={() => change(item.id, -1)}
              >
                −
              </button>
              <span className="ae-stepper-n" aria-label={`Votes on ${item.name}`}>
                {n}
              </span>
              <button
                type="button"
                className="ae-stepper-btn"
                aria-label={`Add a vote to ${item.name}`}
                disabled={n >= perItemMax || left <= 0}
                onClick={() => change(item.id, 1)}
              >
                +
              </button>
            </li>
          );
        })}
      </ol>
      <p className="ae-stepper-left" role="status">
        {votesWord(left)} left
      </p>
    </div>
  );
}
