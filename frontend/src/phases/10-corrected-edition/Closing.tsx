import type { ConsoleClosing, ConsoleCorrectionItem, Metrics, PhaseTaken } from "../../api";
import { Edition } from "../../edition";
import { Button, Chip, Kicker } from "../../ui";

/** A phase's time against its budget, with the overrun marked once it is a whole minute, as
 * the console's live over-time check does. */
function PhaseTime({ phase }: { phase: PhaseTaken }) {
  const minutes = Math.floor(phase.seconds / 60);
  const over = Math.floor((phase.seconds - phase.budget_minutes * 60) / 60);
  return (
    <>
      {minutes} of {phase.budget_minutes} min
      {over >= 1 && (
        <>
          {" "}
          <Chip level="note">+{over} min</Chip>
        </>
      )}
    </>
  );
}

/** How the session went, kept at print: counts, and each phase's time against its budget. */
export function HowItWent({ metrics }: { metrics: Metrics }) {
  const { people, notes, board, ballots } = metrics;
  const counts: [string, number][] = [
    ["Joined", people.joined],
    ["Joined late", people.joined_late],
    ["Removed", people.removed],
    ["Pieces shared", notes.shared],
    ["Notes deleted unshared", notes.deleted_unshared],
    ["Marked already said", notes.already_said],
    ["Board items", board.items],
    ["Questions asked", board.questions_asked],
    ["Questions answered", board.questions_answered],
    ["Ballots cast", ballots.cast],
  ];
  return (
    <section aria-label="How it went">
      <Kicker tone="dim">How it went</Kicker>
      <ul className="rows">
        {counts.map(([label, n]) => (
          <li key={label}>
            <span>{label}</span>
            <span>{n}</span>
          </li>
        ))}
      </ul>
      <table className="phase-times" aria-label="Time taken">
        <thead>
          <tr>
            <th scope="col">Phase</th>
            <th scope="col">Time taken</th>
          </tr>
        </thead>
        <tbody>
          {metrics.phases.map((p) => (
            <tr key={p.phase}>
              <th scope="row">
                {p.phase} {p.name}
              </th>
              <td>
                <PhaseTime phase={p} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

interface ConsoleClosingProps {
  decisionName: string;
  closing: ConsoleClosing;
  items: ConsoleCorrectionItem[];
  /** Kept at print; null before. */
  metrics: Metrics | null;
  onPrint: () => Promise<unknown>;
}

/** How many have answered each question, never what, then the printed edition beside how the
 * session went. */
export function ConsoleClosingPanel({ decisionName, closing, items, metrics, onPrint }: ConsoleClosingProps) {
  if (closing.printed) {
    return (
      <div className="columns">
        <Edition decisionName={decisionName} closing={closing} items={items} />
        {metrics && (
          <aside>
            <HowItWent metrics={metrics} />
          </aside>
        )}
      </div>
    );
  }
  return (
    <>
      <ul className="rows" aria-label="Answers in">
        <li>
          <span>Closing confidence</span>
          <span>
            {closing.confidence_in} of {closing.confidence_of}
          </span>
        </li>
        <li>
          <span>Said everything?</span>
          <span>
            {closing.said_in} of {closing.said_of}
          </span>
        </li>
        <li>
          <span>The owner's call</span>
          <span>{closing.call_made ? "Made" : "Not yet"}</span>
        </li>
      </ul>
      <Button variant="primary" onClick={() => void onPrint()}>
        Print the corrected edition
      </Button>
    </>
  );
}
