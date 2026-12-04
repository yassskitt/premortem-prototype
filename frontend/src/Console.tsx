import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  type ConsoleState,
  type PressDaySummary,
  acknowledgeLateJoin,
  advance,
  consoleState,
  createPressDay,
  listPressDays,
  removeContributor,
} from "./api";
import { formatEditionDate } from "./Masthead";
import { usePoll } from "./poll";

export function PressDayList({ onOpen }: { onOpen: (id: number) => void }) {
  const [pressDays, setPressDays] = useState<PressDaySummary[]>();
  const [decisionName, setDecisionName] = useState("");
  const [editionDate, setEditionDate] = useState("");
  const [story, setStory] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listPressDays()
      .then(setPressDays)
      .catch((e: Error) => setError(e.message));
  }, []);

  async function onCreate(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      const created = await createPressDay({ decision_name: decisionName, edition_date: editionDate, story });
      onOpen(created.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="columns">
      <form onSubmit={onCreate}>
        <p className="kicker">New press day</p>
        <h1 className="screen-title">Set the story</h1>
        <p className="hint">These can't be changed once the press day is created.</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="field">
          <label htmlFor="decision-name">The decision's name</label>
          <input
            id="decision-name"
            value={decisionName}
            maxLength={120}
            onChange={(e) => setDecisionName(e.target.value)}
          />
        </div>
        <div className="field">
          <label htmlFor="edition-date">Edition date</label>
          <input id="edition-date" type="date" value={editionDate} onChange={(e) => setEditionDate(e.target.value)} />
        </div>
        <div className="field field-wide">
          <label htmlFor="story">The story</label>
          <textarea id="story" value={story} maxLength={5000} onChange={(e) => setStory(e.target.value)} />
        </div>
        <button type="submit" className="pill pill-primary">
          Create press day
        </button>
      </form>
      <aside>
        <p className="kicker">Your press days</p>
        {pressDays?.length === 0 && <p className="hint">None yet.</p>}
        <ul className="rows">
          {pressDays?.map((p) => (
            <li key={p.id}>
              <span>
                {p.decision_name}
                <span className="hint">
                  {" "}
                  · {formatEditionDate(p.edition_date)} · {p.phase.code} {p.phase.name}
                </span>
              </span>
              <button type="button" className="pill pill-secondary" onClick={() => onOpen(p.id)}>
                Open
              </button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

function PhaseTrack({ state }: { state: ConsoleState }) {
  return (
    <ol className="track" aria-label="Phases">
      <li className="skipped">01 Prep · skipped</li>
      {state.phases.map((p) => (
        <li key={p.code} aria-current={p.code === state.phase.code ? "step" : undefined}>
          {p.code} {p.name}
        </li>
      ))}
    </ol>
  );
}

export function PressDayConsole({ id }: { id: number }) {
  const load = useCallback(() => consoleState(id), [id]);
  const { data: state, error: loadError, replace } = usePoll(load);
  const [error, setError] = useState<string | null>(null);

  async function act(action: () => Promise<ConsoleState>) {
    setError(null);
    try {
      replace(await action());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  // A failed refresh says so, rather than leaving an old state on screen as if it were current.
  const shown = error ?? loadError?.message;
  const alert = shown && (
    <p role="alert" className="error">
      {shown}
    </p>
  );
  if (!state) return alert || null;

  const order = state.phases.map((p) => p.code);
  const following = state.phases[order.indexOf(state.phase.code) + 1];
  const late = state.contributors.filter((c) => c.joined_late);

  return (
    <>
      <PhaseTrack state={state} />
      {alert}
      <div className="columns">
        <section>
          <p className="kicker">Phase {state.phase.code}</p>
          <h1 className="screen-title">{state.phase.name}</h1>
          {state.phase.code === "02" && (
            <>
              <p className="label">Join code</p>
              <p className="join-code">{state.join_code}</p>
              <p>
                <a href={state.screen_url} target="_blank" rel="noreferrer">
                  Open the shared screen
                </a>
              </p>
              <p className="label">{state.decision_name}</p>
              <p className="story">{state.story}</p>
            </>
          )}
          {following && (
            <button
              type="button"
              className="pill pill-primary"
              onClick={() => act(() => advance(id, state.phase.code))}
            >
              Advance to {following.code} {following.name}
            </button>
          )}
        </section>
        <aside>
          <p className="count">{state.here} here</p>
          <p className="kicker">Live checks</p>
          {late.length === 0 && <p className="hint">None.</p>}
          <ul className="rows">
            {late.map((c) => (
              <li key={c.id}>
                <span>
                  <span className={c.late_acknowledged ? "chip chip-ackd" : "chip chip-hold"}>
                    {c.late_acknowledged ? "Ack'd" : "Hold"}
                  </span>{" "}
                  L1 · {c.name} · Joined late
                </span>
                {!c.late_acknowledged && (
                  <button
                    type="button"
                    className="pill pill-secondary"
                    onClick={() => act(() => acknowledgeLateJoin(id, c.id))}
                  >
                    Acknowledge
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="kicker">In the room</p>
          <ul className="rows">
            {state.contributors.map((c) => (
              <li key={c.id}>
                <span>{c.name}</span>
                <button
                  type="button"
                  className="pill pill-secondary"
                  aria-label={`Remove ${c.name}`}
                  onClick={() => act(() => removeContributor(id, c.id))}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
