import { type FormEvent, useCallback, useEffect, useState } from "react";

import { type BoardActions, ConsoleBoard } from "./Board";
import {
  ApiError,
  type ConsolePiece,
  type ConsoleState,
  type PressDaySummary,
  type Round,
  acknowledgeLateJoin,
  acknowledgeOwnerReply,
  advance,
  askAuthor,
  breakTie,
  consoleState,
  createPressDay,
  issueRejoinCode,
  keepSeparate,
  listPressDays,
  markOwner,
  mergeItems,
  nextSpeaker,
  ownerReplied,
  printEdition,
  removeContributor,
  retitleItem,
  revealVotes,
  saveCorrection,
  workOn,
} from "./api";
import { ConsoleClosingPanel, ConsoleCorrection, notReadyToPrint } from "./Correction";
import {
  WRITING_PROMPT,
  failureHeadline,
  formatCountdown,
  headlineLine,
} from "./headline";
import { formatEditionDate } from "./Masthead";
import { usePoll } from "./poll";
import { ConsoleVotePanel } from "./Vote";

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

/** The owner can be marked until sharing starts. */
const OWNER_PHASES = ["02", "03", "04"];

function clockTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function Pieces({ pieces }: { pieces: ConsolePiece[] }) {
  return (
    <ol className="rows pieces" aria-label="On the record">
      {pieces.map((p) => (
        <li key={p.id}>
          <div>
            <p className="piece">
              <strong>{p.speaker}</strong>: {p.text}
            </p>
            {p.also_said.length > 0 && (
              <ul className="also-said" aria-label={`Already said by others: ${p.text}`}>
                {p.also_said.map((a, i) => (
                  <li key={i}>
                    {a.name}: {a.text}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </li>
      ))}
    </ol>
  );
}

interface SharingProps {
  round: Round<ConsolePiece>;
  onNext: () => void;
  onOwnerReplied: () => void;
}

function Sharing({ round, onNext, onOwnerReplied }: SharingProps) {
  const piece = round.pieces.find((p) => p.id === round.piece);
  return (
    <>
      <p className="kicker">Turn order · pass {round.pass}</p>
      <ol className="order" aria-label="Turn order">
        {round.order.map((p) => (
          <li key={p.id} aria-current={p.id === round.speaker?.id ? "step" : undefined}>
            {p.name}
            {p.owner && " · Owner"}
          </li>
        ))}
      </ol>
      {round.speaker ? (
        <div className="paper">
          <p className="label">Speaking: {round.speaker.name}</p>
          {piece && <p className="piece">{piece.text}</p>}
          {round.chosen && !piece && <p className="hint">{round.speaker.name} passed</p>}
          {!round.chosen && <p className="hint">Choosing a note…</p>}
          <button type="button" className="pill pill-primary" onClick={onNext}>
            Next speaker
          </button>
        </div>
      ) : (
        <p role="status">Everyone has passed</p>
      )}
      <button type="button" className="pill pill-secondary" onClick={onOwnerReplied}>
        Owner replied
      </button>
      <p className="kicker">On the record</p>
      {round.pieces.length === 0 ? <p className="hint">Nothing shared yet.</p> : <Pieces pieces={round.pieces} />}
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

  /** A board write; refused because the board changed elsewhere, it shows the board as it is now. */
  async function boardAct(action: () => Promise<ConsoleState>): Promise<boolean> {
    setError(null);
    setIssued(null);
    try {
      replace(await action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      // A failed reload is left to the next poll, which reports it.
      if (e instanceof ApiError && e.status === 409) void consoleState(id).then(replace, () => undefined);
      return false;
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
  const ownerPhase = OWNER_PHASES.includes(state.phase.code);
  const ownerNeeded = ownerPhase && !state.contributors.some((c) => c.owner);
  const round = state.phase.code === "05" ? state.round : null;
  const roundOn = round !== null && !round.over;
  const board = state.phase.code === "06b" ? state.board : null;
  const version = board?.version ?? 0;
  const vote = state.phase.code === "07" ? state.vote : null;
  const notRevealed = vote !== null && !vote.revealed;
  const tieOpen = vote !== null && vote.revealed && vote.top === null;
  const correction = state.phase.code === "08" ? state.correction : null;
  const notReady = correction && notReadyToPrint(correction);
  const closing = state.phase.code === "10" ? state.closing : null;
  const boardActions: BoardActions = {
    merge: (items) => boardAct(() => mergeItems(id, version, items)),
    keepSeparate: (piece) => boardAct(() => keepSeparate(id, version, piece)),
    retitle: (item, title) => boardAct(() => retitleItem(id, version, item, title)),
    ask: (piece, question) => boardAct(() => askAuthor(id, piece, question)),
  };
  const noChecks =
    late.length === 0 &&
    locked.length === 0 &&
    !ownerNeeded &&
    !notReady &&
    state.owner_replies.length === 0 &&
    !state.over_time;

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
              {secondsLeft <= state.prompt_at_seconds_left && (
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
          {round && (
            <Sharing
              round={round}
              onNext={() => act(() => nextSpeaker(id, round.turn))}
              onOwnerReplied={() => act(() => ownerReplied(id))}
            />
          )}
          {board && <ConsoleBoard board={board} actions={boardActions} />}
          {vote && (
            <ConsoleVotePanel
              vote={vote}
              onReveal={() => act(() => revealVotes(id))}
              onBreakTie={(top) => act(() => breakTie(id, top))}
            />
          )}
          {correction && (
            <ConsoleCorrection
              correction={correction}
              contributors={state.contributors}
              onSave={(item, change) => act(() => saveCorrection(id, item, change))}
              onWorkOn={(item) => act(() => workOn(id, item))}
            />
          )}
          {closing && (
            <ConsoleClosingPanel
              decisionName={state.decision_name}
              closing={closing}
              items={state.correction?.items ?? []}
              onPrint={() => act(() => printEdition(id))}
            />
          )}
          {following && (
            <button
              type="button"
              className={roundOn ? "pill pill-secondary" : "pill pill-primary"}
              disabled={writingOpen || (writing && ownerNeeded) || roundOn || notRevealed || tieOpen || !!notReady}
              onClick={() => act(() => advance(id, state.phase.code))}
            >
              Advance to {following.code} {following.name}
            </button>
          )}
          {writingOpen && <p className="hint">Writing time isn't over</p>}
          {writing && ownerNeeded && <p className="hint">Mark the owner first</p>}
          {roundOn && <p className="hint">The sharing round isn't over</p>}
          {notRevealed && <p className="hint">Reveal the votes first</p>}
          {tieOpen && <p className="hint">Break the tie first</p>}
          {notReady && <p className="hint">Not ready to print</p>}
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
          {noChecks && <p className="hint">None.</p>}
          <ul className="rows">
            {ownerNeeded && (
              <li>
                <span>
                  <span className="chip chip-needed">Needed</span> Mark the owner
                </span>
              </li>
            )}
            {notReady && (
              <li>
                <span>
                  <span className="chip chip-needed">Needed</span> L4 · Not ready to print: {notReady}
                </span>
              </li>
            )}
            {state.over_time && (
              <li>
                <span>
                  <span className="chip chip-note">Note</span> L3 · Over time: {state.over_time.phase.name} +
                  {state.over_time.minutes} min
                </span>
              </li>
            )}
            {state.owner_replies.map((r) => (
              <li key={`reply-${r.id}`}>
                <span>
                  <span className={r.acknowledged ? "chip chip-ackd" : "chip chip-note"}>
                    {r.acknowledged ? "Ack'd" : "Note"}
                  </span>{" "}
                  L2 · {r.speaker ? `Owner replied during ${r.speaker}'s turn` : "Owner replied between turns"} ·{" "}
                  {clockTime(r.at)}
                </span>
                {!r.acknowledged && (
                  <button
                    type="button"
                    className="pill pill-secondary"
                    aria-label={`Acknowledge owner reply at ${clockTime(r.at)}`}
                    onClick={() => act(() => acknowledgeOwnerReply(id, r.id))}
                  >
                    Acknowledge
                  </button>
                )}
              </li>
            ))}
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
                <span>
                  {c.name}
                  {c.owner && <span className="hint"> · Owner</span>}
                </span>
                <span className="actions">
                  {ownerPhase && !c.owner && (
                    <button
                      type="button"
                      className="pill pill-secondary"
                      aria-label={`Mark ${c.name} as the owner`}
                      onClick={() => act(() => markOwner(id, c.id))}
                    >
                      Mark owner
                    </button>
                  )}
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
