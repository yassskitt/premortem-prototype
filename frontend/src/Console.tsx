import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  type ConsoleState,
  type PressDaySummary,
  acknowledgeLateJoin,
  advance,
  consoleState,
  createPressDay,
  issueRejoinCode,
  listPressDays,
  removeContributor,
} from "./api";
import {
  PROMPT_AT_SECONDS_LEFT,
  WRITING_PROMPT,
  failureHeadline,
  formatCountdown,
  headlineLine,
} from "./headline";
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

/** Where the room connects: the tunnel's address, with the screen and phone links on it. */
function PublicAddress({ state }: { state: ConsoleState }) {
  const base = state.public_url ?? "";
  return (
    <>
      <p className="kicker">Public address</p>
      {state.public_url ? (
        <p className="public-link">{state.public_url}</p>
      ) : (
        <p className="hint">No tunnel: run make tunnel ENV=…</p>
      )}
      <p>
        <a href={`${base}${state.screen_url}`} target="_blank" rel="noreferrer">
          Open the shared screen
        </a>
      </p>
      {state.public_url && (
        <p className="public-link">
          Phone link: <a href={`${base}/join/?code=${state.join_code}`}>{`${base}/join/?code=${state.join_code}`}</a>
        </p>
      )}
    </>
  );
}

export function PressDayConsole({ id }: { id: number }) {
  const load = useCallback(() => consoleState(id), [id]);
  const { data: state, error: loadError, replace } = usePoll(load);
  const [error, setError] = useState<string | null>(null);
  // A new rejoin code is in one reply only, so it shows until the next action and never again.
  const [issued, setIssued] = useState<{ name: string; code: string } | null>(null);

  async function act(action: () => Promise<ConsoleState>) {
    setError(null);
    setIssued(null);
    try {
      replace(await action());
    } catch (e) {
      setError((e as Error).message);
    }
  }

  function newRejoinCode(contributorId: number) {
    return act(async () => {
      const { issued_rejoin_code, ...next } = await issueRejoinCode(id, contributorId);
      setIssued(issued_rejoin_code);
      return next;
    });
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
  const locked = state.contributors.filter((c) => c.locked);
  const writing = state.phase.code === "04";
  const secondsLeft = state.seconds_left ?? 0;
  const writingOpen = writing && secondsLeft > 0;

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
              <p className="label">{state.decision_name}</p>
              <p className="story">{state.story}</p>
            </>
          )}
          {state.phase.code === "03" && (
            <div className="paper read-aloud" aria-label="Read aloud">
              <p>{headlineLine(state.edition_date)}</p>
              <p className="failure-headline">{failureHeadline(state.decision_name)}</p>
            </div>
          )}
          {writing && (
            <>
              <p className="timer" aria-label="Time left">
                {formatCountdown(secondsLeft)}
              </p>
              {secondsLeft <= PROMPT_AT_SECONDS_LEFT && (
                <div className="paper read-aloud" aria-label="Read aloud">
                  <p>
                    <span className="chip chip-hold">Read the prompt aloud</span>
                  </p>
                  <p>{WRITING_PROMPT}</p>
                </div>
              )}
              <p className="kicker">Notes written</p>
              <ul className="rows" aria-label="Notes written">
                {state.contributors.map((c) => (
                  <li key={c.id}>
                    <span>{c.name}</span>
                    <span>{c.notes}</span>
                  </li>
                ))}
              </ul>
            </>
          )}
          {following && (
            <button
              type="button"
              className="pill pill-primary"
              disabled={writingOpen}
              onClick={() => act(() => advance(id, state.phase.code))}
            >
              Advance to {following.code} {following.name}
            </button>
          )}
          {writingOpen && <p className="hint">Writing time isn't over</p>}
        </section>
        <aside>
          <p className="count">{state.here} here</p>
          <PublicAddress state={state} />
          {issued && (
            <p role="status">
              New rejoin code for {issued.name}: <strong>{issued.code}</strong>
            </p>
          )}
          {state.phase.code === "02" && (
            <p>
              Confidence sealed: {state.confidence_sealed} of {state.confidence_expected}
            </p>
          )}
          <p className="kicker">Live checks</p>
          {late.length === 0 && locked.length === 0 && <p className="hint">None.</p>}
          <ul className="rows">
            {locked.map((c) => (
              <li key={`locked-${c.id}`}>
                <span>
                  <span className="chip chip-hold">Hold</span> Wrong rejoin codes for {c.name}
                </span>
              </li>
            ))}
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
                <span className="actions">
                  <button
                    type="button"
                    className="pill pill-secondary"
                    aria-label={`New rejoin code for ${c.name}`}
                    onClick={() => newRejoinCode(c.id)}
                  >
                    New rejoin code
                  </button>
                  <button
                    type="button"
                    className="pill pill-secondary"
                    aria-label={`Remove ${c.name}`}
                    onClick={() => act(() => removeContributor(id, c.id))}
                  >
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
