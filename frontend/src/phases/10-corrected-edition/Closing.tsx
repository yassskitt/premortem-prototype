import type { ConsoleClosing, ConsoleState, Metrics, PhaseTaken } from "../../api";
import { Edition } from "../../edition";
import { Button, Chip, Kicker } from "../../ui";
import { ExportPreview, RatingsSealed, RatingsTotals } from "./Record";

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
  state: ConsoleState;
  closing: ConsoleClosing;
  onPrint: () => Promise<unknown>;
  onExport: () => void;
  onEnd: () => Promise<unknown>;
}

/** Before print, whether the owner has recorded the call on their phone, never which. A call
 * stands if its owner is removed after making it. */
function OwnersDecisionStatus({ closing, owner }: { closing: ConsoleClosing; owner: string | null }) {
  return (
    <section aria-label="The owner's decision">
      <Kicker tone="dim">The owner's decision</Kicker>
      {closing.call_made ? (
        <p>Recorded</p>
      ) : owner === null ? (
        <p>No owner to decide</p>
      ) : (
        <>
          <p>Waiting for {owner}…</p>
          <p className="hint">{owner} records this on their phone.</p>
        </>
      )}
    </section>
  );
}

/** Before print: the owner's decision and how many have answered each question, never what.
 * After: the printed edition beside how the session went, the room's totals, the export and
 * the end of the press day. */
export function ConsoleClosingPanel({ state, closing, onPrint, onExport, onEnd }: ConsoleClosingProps) {
  const items = state.correction?.items ?? [];
  if (closing.printed) {
    return (
      <>
        <div className="columns">
          <Edition decisionName={state.decision_name} closing={closing} items={items} />
          {state.metrics && (
            <aside>
              <HowItWent metrics={state.metrics} />
            </aside>
          )}
        </div>
        {closing.totals && <RatingsTotals totals={closing.totals} metrics={state.metrics} />}
        <ExportPreview state={state} onExport={onExport} />
        <p className="actions">
          <Button variant="secondary" onClick={() => void onEnd()}>
            End session for everyone
          </Button>
        </p>
      </>
    );
  }
  const owner = state.contributors.find((c) => c.owner)?.name ?? null;
  return (
    <>
      <OwnersDecisionStatus closing={closing} owner={owner} />
      <RatingsSealed closing={closing} />
      <Button variant="primary" onClick={() => void onPrint()}>
        Print the corrected edition
      </Button>
    </>
  );
}
