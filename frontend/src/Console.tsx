import { type FormEvent, type ReactNode, useCallback, useEffect, useState } from "react";

import { type BoardActions, ConsoleBoard } from "./Board";
import {
  ApiError,
  type ConsoleContributor,
  type ConsolePiece,
  type ConsoleState,
  type PhaseClock,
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
  timeLeft,
  workOn,
} from "./api";
import { ConsoleClosingPanel, ConsoleCorrection, READY_HINT, list, notReadyToPrint } from "./Correction";
import { OFF_THE_RECORD, formatCountdown, formatEditionDate, formatEditionDay } from "./headline";
import { usePoll } from "./poll";
import { CrossIcon, KeyIcon, StarIcon } from "./RoomIcons";
import { tabTitle, useTabTitle } from "./title";
import { railOf } from "./turns";
import { ConsoleVotePanel } from "./Vote";
import {
  Button,
  CheckRow,
  Chip,
  Field,
  Headline,
  Kicker,
  PhaseStrip,
  PhaseTimer,
  Piece,
  Title,
  TurnCard,
  TurnRail,
  WritingBar,
  WritingPrompt,
} from "./ui";

/** The day an edition printed, in the facilitator's own time zone. */
function printedDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export const SUCCESS_LOOKS_LIKE = "Success looks like";
export const OPTIONAL = "Optional";
/** L1's explainer: before writing ends a late joiner can still add to the round on the record. */
export const LET_IN_BEFORE_WRITING = "Missed the confidence rating before. Joining now adds them to the round on the record.";
export const LET_IN_AFTER_WRITING = "Missed the confidence rating and Off the record. Joining now lets them follow from here.";

export function PressDayList({ onOpen }: { onOpen: (id: number) => void }) {
  const [pressDays, setPressDays] = useState<PressDaySummary[]>();
  const [decisionName, setDecisionName] = useState("");
  const [editionDate, setEditionDate] = useState("");
  const [story, setStory] = useState("");
  const [success, setSuccess] = useState("");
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
      const created = await createPressDay({
        decision_name: decisionName,
        edition_date: editionDate,
        story,
        success,
      });
      onOpen(created.id);
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="columns">
      <form onSubmit={onCreate}>
        <Kicker>New press day</Kicker>
        <Title>Set the story</Title>
        <p className="hint">These can't be changed once the press day is created.</p>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <Field
          label="The decision's name"
          id="decision-name"
          display
          value={decisionName}
          maxLength={120}
          onChange={(e) => setDecisionName(e.target.value)}
        />
        <Field
          label="Edition date"
          id="edition-date"
          type="date"
          value={editionDate}
          onChange={(e) => setEditionDate(e.target.value)}
        />
        <Field
          className="field-wide"
          label="The story"
          id="story"
          multiline
          rows={6}
          value={story}
          maxLength={5000}
          onChange={(e) => setStory(e.target.value)}
        />
        <Field
          className="field-wide"
          label={SUCCESS_LOOKS_LIKE}
          id="success"
          hint={OPTIONAL}
          multiline
          rows={2}
          value={success}
          maxLength={500}
          onChange={(e) => setSuccess(e.target.value)}
        />
        <Button variant="primary" type="submit">
          Create press day
        </Button>
      </form>
      <aside>
        <Kicker tone="dim">Your press days</Kicker>
        {pressDays?.length === 0 && <p className="hint">None yet.</p>}
        <ul className="rows">
          {pressDays?.map((p) => (
            <li key={p.id}>
              <span>
                {p.decision_name}
                <span className="hint">
                  {" "}
                  · {formatEditionDate(p.edition_date)} ·{" "}
                  {p.printed_at ? `Printed ${printedDate(p.printed_at)}` : `${p.phase.code} ${p.phase.name}`}
                </span>
              </span>
              <Button variant="secondary" onClick={() => onOpen(p.id)}>
                Open
              </Button>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}

interface PhaseTrackProps {
  state: ConsoleState;
  /** The finished phase being looked back at, or null on the live one. */
  viewing: string | null;
  /** Absent once printed: the earlier phases' data is gone. */
  onLookBack?: (code: string) => void;
}

function PhaseTrack({ state, viewing, onLookBack }: PhaseTrackProps) {
  const now = state.phases.findIndex((p) => p.code === state.phase.code);
  return (
    <PhaseStrip
      onSelect={onLookBack}
      viewing={viewing ?? undefined}
      phases={[
        { num: "01", label: "Prep · skipped", state: "skipped" },
        ...state.phases.map((p, i) => ({
          num: p.code,
          label: p.name,
          state: i < now ? ("done" as const) : i === now ? ("now" as const) : ("later" as const),
        })),
      ]}
    />
  );
}

/** Where the room connects: the tunnel's address, with the screen and phone links on it. */
function PublicAddress({ state }: { state: ConsoleState }) {
  const base = state.public_url ?? "";
  return (
    <>
      <Kicker tone="dim">Public address</Kicker>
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
      {state.public_url && state.join_code && (
        <p className="public-link">
          Phone link: <a href={`${base}/join/?code=${state.join_code}`}>{`${base}/join/?code=${state.join_code}`}</a>
        </p>
      )}
    </>
  );
}

/** The owner can be marked until sharing starts. */
const OWNER_PHASES = ["02", "03", "04"];

export const ALSO_SAID_LEGEND = "Newest first · “+n” = others had it too";

/** The record, newest first; a piece others also said carries "+n" and their notes. */
function Pieces({ pieces }: { pieces: ConsolePiece[] }) {
  return (
    <ol className="pieces" aria-label="On the record">
      {[...pieces].reverse().map((p) => (
        <li key={p.id}>
          <Piece text={p.text} author={p.speaker}>
            {p.also_said.length > 0 && (
              <>
                <span className="also-said-count">+{p.also_said.length}</span>
                <ul className="also-said" aria-label={`Already said by others: ${p.text}`}>
                  {p.also_said.map((a, i) => (
                    <li key={i}>
                      {a.name}: {a.text}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Piece>
        </li>
      ))}
    </ol>
  );
}

interface SharingProps {
  round: Round<ConsolePiece>;
  onNext: () => void;
  onOwnerReplied: () => void;
  /** Looking back at a finished 05: the order and the record, and no controls. */
  readOnly?: boolean;
}

export const VALUES_SEALED = "Values are sealed.";
const BEFORE_WE_START_SCRIPT =
  "Take two minutes to read the story on your phone. Then rate, privately, how confident you are this plan will succeed. Nobody sees your number, not me, not the owner. The room only sees the total, at the end.";
export const WHO_NOT_WHAT = "You see who has rated, never what. The room sees only the total shift, at close.";
export const COUNTS_ONLY = "Counts only. You never see a note until it goes on the record.";
export const REPLIES_LOCKED = "Replies stay locked until everyone passes in a row.";
export const NO_REPLIES = "No replies or rebuttals until the round ends, including from the owner.";

/** Under the notes counts in 04: what the facilitator can't see, and what comes after. */
function WritingRules() {
  return (
    <>
      <p className="hint">{COUNTS_ONLY}</p>
      <p className="hint">{REPLIES_LOCKED}</p>
    </>
  );
}

export const NOTES_SO_FAR = "Contributors · notes so far";

/** Under 04's advance: the phones stop by themselves, the round doesn't start by itself. */
export function writingOverCaption(writingSeconds: number): string {
  return `Phones show “Writing time is over” at ${formatCountdown(writingSeconds)}. You still start the round.`;
}

function sinceLine(since: number): string {
  return since === 0 ? "none since prompt" : `+${since} since prompt`;
}

/** One pip per note: those before the prompt, then those since. */
function Pips({ before, since }: { before: number; since: number }) {
  return (
    <span className="pips" aria-hidden="true">
      {Array.from({ length: before }, (_, i) => (
        <span key={`b${i}`} className="pip pip-before" />
      ))}
      {Array.from({ length: since }, (_, i) => (
        <span key={`s${i}`} className="pip pip-since" />
      ))}
    </span>
  );
}

interface WritingLiveProps {
  contributors: ConsoleContributor[];
  secondsLeft: number;
  writingSeconds: number;
  promptAt: number;
}

/** Live 04: the clock in its two parts, what the phones show, and each person's counts. */
function WritingLive({ contributors, secondsLeft, writingSeconds, promptAt }: WritingLiveProps) {
  const sent = secondsLeft <= promptAt;
  const elapsed = Math.min(writingSeconds, writingSeconds - secondsLeft);
  return (
    <>
      {sent && secondsLeft > 0 && (
        <p>
          <Chip level="role">Prompt live</Chip>
        </p>
      )}
      <PhaseTimer secondsLeft={secondsLeft} />
      <p className="hint">
        left · {formatCountdown(elapsed)} of {formatCountdown(writingSeconds)}
      </p>
      <WritingBar writingSeconds={writingSeconds} promptAt={promptAt} secondsLeft={secondsLeft} variant="console" />
      {sent && (
        <div className="paper read-aloud" aria-label="On phones now">
          <Kicker tone="dim">On phones now</Kicker>
          <p>
            “<WritingPrompt />”
          </p>
        </div>
      )}
      <Kicker tone="dim">{NOTES_SO_FAR}</Kicker>
      <ul className="rows" aria-label={NOTES_SO_FAR}>
        {contributors.map((c) => {
          const notes = c.notes ?? 0;
          const since = c.notes_since_prompt ?? 0;
          return (
            <li key={c.id} className="note-count">
              <span>{c.name}</span>
              <Pips before={notes - since} since={since} />
              <span>
                {notes}
                {sent && <span className="hint"> · {sinceLine(since)}</span>}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="hint pip-legend">
        <span>
          <span className="pip pip-before" aria-hidden="true" /> Before the prompt
        </span>
        <span>
          <span className="pip pip-since" aria-hidden="true" /> Since “what did we do”
        </span>
      </p>
      <WritingRules />
    </>
  );
}

/** Live 04's aside: the room's notes, and how many came since the prompt. */
function RoomTotal({ contributors, promptSent }: { contributors: ConsoleContributor[]; promptSent: boolean }) {
  const total = contributors.reduce((sum, c) => sum + (c.notes ?? 0), 0);
  const since = contributors.reduce((sum, c) => sum + (c.notes_since_prompt ?? 0), 0);
  return (
    <section aria-label="The room · total">
      <Kicker tone="dim">The room · total</Kicker>
      <p className="count">{total}</p>
      <p>notes written</p>
      {promptSent && <p>{since} since the prompt</p>}
    </section>
  );
}

function Sharing({ round, onNext, onOwnerReplied, readOnly = false }: SharingProps) {
  const piece = round.pieces.find((p) => p.id === round.piece);
  return (
    <>
      <TurnRail people={railOf(round)} />
      {round.speaker ? (
        <TurnCard
          name={round.speaker.name}
          text={piece?.text}
          status={round.chosen ? `${round.speaker.name} passed` : "Choosing a note…"}
        >
          <p className="actions">
            {!round.chosen && (
              <Button variant="secondary" onClick={onNext}>
                Pass
              </Button>
            )}
            <Button variant="primary" disabled={!round.chosen} onClick={onNext}>
              Next speaker
            </Button>
          </p>
        </TurnCard>
      ) : (
        <p role="status">Everyone has passed</p>
      )}
      {!readOnly && (
        <Button variant="secondary" onClick={onOwnerReplied}>
          Owner replied
        </Button>
      )}
      <Kicker tone="dim">On the record</Kicker>
      {round.pieces.length === 0 ? (
        <p className="hint">Nothing shared yet.</p>
      ) : (
        <>
          <p className="hint">{ALSO_SAID_LEGEND}</p>
          <Pieces pieces={round.pieces} />
        </>
      )}
      <p className="hint">{NO_REPLIES}</p>
    </>
  );
}

const CUE = "State it as fact, not a question. No “what if” or “imagine”. The room's job is to put the pieces together.";

/** 03's script, to read aloud word for word, with its pauses marked. */
function HeadlineScript({ state }: { state: ConsoleState }) {
  return (
    <>
      <div className="paper read-aloud" aria-label="Read aloud">
        <p className="read-aloud-dateline">
          <span>The Advance Edition</span>
          <span>{formatEditionDate(state.edition_date)}</span>
        </p>
        <p>It's {formatEditionDay(state.edition_date)}.</p>
        <Kicker className="pause">‖ Pause</Kicker>
        <Headline name={state.decision_name} as="p" line="Each of you may hold a piece of why." />
        <Kicker className="pause">‖ Pause · let it land</Kicker>
        <p className="read-aloud-instruction">{OFF_THE_RECORD}</p>
      </div>
      <p className="cue">
        <Chip>Cue</Chip> {CUE}
      </p>
      <section className="hold-frame" aria-label="Hold the frame">
        <div className="hold-frame-head">
          <Title as="h2" size="sm">
            Hold the frame
          </Title>
          <p className="hint">Softening the frame is the first mistake Klein names</p>
        </div>
        <div className="say-avoid">
          <div>
            <Kicker tone="ink">Say</Kicker>
            <ul className="rows" aria-label="Say">
              <li>“It failed.”</li>
              <li>“Why did it fail?”</li>
              <li>
                “What did <em>we</em> do, or not do?”
              </li>
            </ul>
          </div>
          <div>
            <Kicker>Avoid</Kicker>
            <ul className="rows" aria-label="Avoid">
              <li>
                <del>“What could go wrong?”</del>
              </li>
              <li>
                <del>“If it were to fail…”</del>
              </li>
              <li>
                <del>“Any risks we should think about?”</del>
              </li>
            </ul>
          </div>
        </div>
      </section>
    </>
  );
}

interface SequenceStepProps {
  number: number;
  title: string;
  caption: string;
  done?: boolean;
  children?: ReactNode;
}

function SequenceStep({ number, title, caption, done = false, children }: SequenceStepProps) {
  return (
    <li className={done ? "step step-done" : "step"}>
      <span className="step-number" aria-hidden="true">
        {number}
      </span>
      <span className="step-text">
        <strong>{title}</strong>
        <span className="hint">{caption}</span>
      </span>
      {children}
    </li>
  );
}

/** 03's next steps: the reveal already happened, reading is a reminder, then the clock. */
function HeadlineSequence({ writingSeconds, onGo }: { writingSeconds: number; onGo: () => void }) {
  // A reminder for the facilitator only: not kept anywhere, so a reload asks again.
  const [read, setRead] = useState(false);
  return (
    <section className="sequence" aria-label="Sequence">
      <Title as="h2" size="sm">
        Sequence
      </Title>
      <ol>
        <SequenceStep number={1} title="Reveal on every screen" caption="Phones and the shared screen switch together" done>
          <Chip level="clear" />
        </SequenceStep>
        <SequenceStep number={2} title="Read it aloud" caption="Slowly. Pause where marked." done={read}>
          {read ? (
            <Chip level="clear">✓ Read</Chip>
          ) : (
            <Button variant="secondary" onClick={() => setRead(true)}>
              Done
            </Button>
          )}
        </SequenceStep>
        <SequenceStep
          number={3}
          title={`Start the ${formatCountdown(writingSeconds)} clock`}
          caption="Phones open private notes"
        />
      </ol>
      <Button variant="primary" onClick={onGo}>
        Go off the record
      </Button>
      <p className="hint">
        {read ? "Ready. The clock starts on every phone at once." : "You can start now, but read it aloud first."}
      </p>
    </section>
  );
}

/** 02's clock: time left against the budget, then the budget and what's been spent. */
function LobbyClock({ clock }: { clock: PhaseClock }) {
  return (
    <div className="lobby-clock">
      <PhaseTimer secondsLeft={timeLeft(clock)} budget={clock.budget_seconds} />
      <p className="hint">
        <span>budget {formatCountdown(clock.budget_seconds)}</span>
        <span>{formatCountdown(clock.elapsed_seconds)} elapsed</span>
      </p>
    </div>
  );
}

/** The clock as the tab shows it: m:ss, "Time's up" at zero, nothing when the phase has none. */
function clockInTab(secondsLeft: number | null): string {
  if (secondsLeft === null) return "";
  return secondsLeft === 0 ? "Time's up" : formatCountdown(secondsLeft);
}

export function PressDayConsole({ id }: { id: number }) {
  const load = useCallback(() => consoleState(id), [id]);
  const { data: state, error: loadError, replace } = usePoll(load);
  const [error, setError] = useState<string | null>(null);
  // A new rejoin code is in one reply only, so it shows until the next action and never again.
  const [issued, setIssued] = useState<{ name: string; code: string } | null>(null);
  // A finished phase's code while looking back at it; null on the live phase. Only this console
  // moves: the screen and phones stay on the live phase.
  const [viewing, setViewing] = useState<string | null>(null);
  // The id of a correction field to focus once the poll or an action has rendered it.
  const [focusField, setFocusField] = useState<string | null>(null);
  // Late joiners whose L1 check "Not now" has hidden, and the live phase it was hidden in: on this
  // console only, until the phase changes.
  const [notNow, setNotNow] = useState<{ phase: string; ids: number[] }>({ phase: "", ids: [] });

  useEffect(() => {
    if (focusField === null) return;
    const field = document.getElementById(focusField);
    if (!field) return;
    field.focus();
    field.scrollIntoView({ block: "center" });
    setFocusField(null);
  }, [focusField, state]);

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
  // The live phase, not one being looked back at: the tab says what Advance would act on. While
  // the phase has a clock, the tab leads with it, so it can be read from another tab.
  useTabTitle(state && tabTitle(clockInTab(state.seconds_left), "Console", state.phase.name, state.decision_name));
  if (!state) return alert || null;

  const order = state.phases.map((p) => p.code);
  const live = state.phase.code;
  const following = state.phases[order.indexOf(live) + 1];
  // The main column shows `phaseShown`; the sidebar, Advance and its hints always follow `live`.
  const lookingBack = viewing !== null;
  const phaseShown = state.phases.find((p) => p.code === viewing) ?? state.phase;
  const previous = state.phases[order.indexOf(phaseShown.code) - 1];
  const next = state.phases[order.indexOf(phaseShown.code) + 1];
  // Once printed the session is gone: nothing to look back at, nobody to act on, and no check
  // left open.
  const printed = state.printed_at !== null;
  const late = printed ? [] : state.contributors.filter((c) => c.joined_late);
  const locked = state.contributors.filter((c) => c.locked);
  const writing = live === "04";
  const secondsLeft = state.seconds_left ?? 0;
  const writingOpen = writing && secondsLeft > 0;
  const ownerPhase = OWNER_PHASES.includes(live);
  const ownerNeeded = ownerPhase && !state.contributors.some((c) => c.owner);
  const roundOn = live === "05" && state.round !== null && !state.round.over;
  const notRevealed = live === "07" && state.vote !== null && !state.vote.revealed;
  const tieOpen = live === "07" && state.vote !== null && state.vote.revealed && state.vote.top === null;
  const notReady = live === "08" && state.correction !== null ? notReadyToPrint(state.correction) : null;
  const round = phaseShown.code === "05" ? state.round : null;
  const board = phaseShown.code === "06b" ? state.board : null;
  const version = board?.version ?? 0;
  const vote = phaseShown.code === "07" ? state.vote : null;
  const correction = phaseShown.code === "08" ? state.correction : null;
  const closing = phaseShown.code === "10" ? state.closing : null;
  const lobby = !lookingBack && live === "02";
  const unsealed = state.contributors.filter((c) => c.confidence_sealed === false).map((c) => c.name);

  /** Steps the look back to `code`; reaching the live phase ends it. */
  function lookAt(code: string) {
    setViewing(code === live ? null : code);
  }

  const boardActions: BoardActions = {
    merge: (items) => boardAct(() => mergeItems(id, version, items)),
    keepSeparate: (piece) => boardAct(() => keepSeparate(id, version, piece)),
    retitle: (item, title) => boardAct(() => retitleItem(id, version, item, title)),
    ask: (piece, question) => boardAct(() => askAuthor(id, piece, question)),
  };
  // Why Advance is disabled, in the order its hints read; empty when it can move on.
  const blockedBy = [
    writingOpen && "Writing time isn't over",
    writing && ownerNeeded && "Mark the owner first",
    roundOn && "The sharing round isn't over",
    notRevealed && "Reveal the votes first",
    tieOpen && "Break the tie first",
    notReady && "Not ready to print",
  ].filter((hint): hint is string => typeof hint === "string");
  const hasAdvance = !!following && live !== "03";

  /** L4's action: back to the live 08, its item made the working one, and its first missing field focused. */
  function goTo(item: number, field: string) {
    setViewing(null);
    setFocusField(field);
    if (state?.correction?.working !== item) void act(() => workOn(id, item));
  }

  const checks = printed ? [] : liveChecks();

  /** Every open check, most urgent first: the banner shows the first. */
  function liveChecks(): { key: string; row: ReactNode; under?: ReactNode }[] {
    if (!state) return [];
    const found: { key: string; row: ReactNode; under?: ReactNode }[] = [];
    if (ownerNeeded) {
      found.push({ key: "owner", row: <CheckRow banner level="needed" title="Mark the owner" /> });
    }
    if (notReady) {
      found.push({
        key: "L4",
        row: (
          <CheckRow
            banner
            level="needed"
            checkId="L4"
            title={`Not ready to print: ${notReady.place} · ${notReady.item.title} needs ${notReady.needs}`}
            hint={READY_HINT}
            action={
              <Button variant="fix" onClick={() => goTo(notReady.item.id, notReady.field)}>
                Go to {notReady.place}
              </Button>
            }
          />
        ),
      });
    }
    for (const c of locked) {
      found.push({
        key: `locked-${c.id}`,
        row: <CheckRow banner level="hold" title={`Wrong rejoin codes for ${c.name}`} />,
      });
    }
    const hidden = notNow.phase === live ? notNow.ids : [];
    for (const c of late.filter((c) => !c.late_acknowledged && !hidden.includes(c.id))) {
      found.push({
        key: `L1-${c.id}`,
        row: (
          <CheckRow
            banner
            level="hold"
            checkId="L1"
            title={`${c.name} is waiting to join`}
            hint={writingOpen || live === "03" ? LET_IN_BEFORE_WRITING : LET_IN_AFTER_WRITING}
            action={
              <>
                <Button variant="solid" onClick={() => act(() => acknowledgeLateJoin(id, c.id))}>
                  Let {c.name} in
                </Button>
                <Button variant="secondary" onClick={() => setNotNow({ phase: live, ids: [...hidden, c.id] })}>
                  Not now
                </Button>
              </>
            }
          />
        ),
      });
    }
    if (live === "05") {
      const owner = state.contributors.find((c) => c.owner && !c.removed)?.name;
      const speaker = state.round?.speaker ?? null;
      const order = state.round?.order ?? [];
      const nextUp = speaker
        ? order.slice(order.findIndex((o) => o.id === speaker.id) + 1).find((o) => !o.owner)
        : undefined;
      for (const r of state.owner_replies.filter((r) => !r.acknowledged)) {
        found.push({
          key: `L2-${r.id}`,
          row: (
            <CheckRow
              banner
              level="note"
              checkId="L2"
              title={
                r.speaker
                  ? `${owner ?? "The owner"} is responding to ${r.speaker}'s reason`
                  : `${owner ?? "The owner"} replied between turns`
              }
              hint={`Cue: “${owner ?? "The owner"}, hold that until the round ends.”${nextUp ? ` Next up, ${nextUp.name}.` : ""}`}
              action={
                <Button variant="solid" onClick={() => act(() => acknowledgeOwnerReply(id, r.id))}>
                  Cue {owner ?? "the owner"}
                </Button>
              }
            />
          ),
          under: <p className="hint">Logs the time and whose turn it was, never what was said.</p>,
        });
      }
    }
    if (state.over_time) {
      const { phase, minutes } = state.over_time;
      const canMoveOn = hasAdvance && blockedBy.length === 0;
      found.push({
        key: "L3",
        row: (
          <CheckRow
            banner
            level="note"
            checkId="L3"
            title={`${phase.name} is ${minutes} ${minutes === 1 ? "minute" : "minutes"} over`}
            hint={blockedBy[0]}
            action={
              canMoveOn && (
                <Button variant="solid" onClick={() => act(() => advance(id, live))}>
                  Move on
                </Button>
              )
            }
          />
        ),
      });
    }
    return found;
  }
  const shownCheck = checks[0];
  const moreChecks = checks.length - 1;

  return (
    <>
      <PhaseTrack state={state} viewing={viewing} onLookBack={printed ? undefined : lookAt} />
      {shownCheck && (
        <section className="live-checks" aria-label="Live checks">
          {shownCheck.row}
          {shownCheck.under}
          {moreChecks > 0 && <p className="hint">{moreChecks} more after this</p>}
        </section>
      )}
      {alert}
      <div className="columns">
        <section>
          <Kicker>Phase {phaseShown.code}</Kicker>
          <Title>{phaseShown.name}</Title>
          {lookingBack && <p className="hint">Looking back · read-only · as the press day is now</p>}
          {phaseShown.code === "02" && (
            <>
              <p className="label">Join code</p>
              <p className="join-code">{state.join_code}</p>
              <p className="label">{state.decision_name}</p>
              <p className="story">{state.story}</p>
              {state.success && (
                <>
                  <Kicker tone="dim">{SUCCESS_LOOKS_LIKE}</Kicker>
                  <p className="story">{state.success}</p>
                </>
              )}
              {lobby && (
                <div className="paper read-aloud" aria-label="Read aloud">
                  <p className="read-aloud-head">
                    <span className="ae-kicker">Say</span>
                    <span className="hint">Read aloud · stay neutral</span>
                  </p>
                  <p>“{BEFORE_WE_START_SCRIPT}”</p>
                </div>
              )}
              {lobby && state.phase_clock && <LobbyClock clock={state.phase_clock} />}
              <p className="label">{VALUES_SEALED}</p>
              <p className="hint">{WHO_NOT_WHAT}</p>
            </>
          )}
          {lobby && unsealed.length > 0 && (
            <p>
              <Chip level="hold">Hold</Chip> Moving on now marks {list(unsealed)} as missing the first
              confidence answer. They can still write, share and help choose the lead.
            </p>
          )}
          {phaseShown.code === "03" && <HeadlineScript state={state} />}
          {!lookingBack && live === "03" && (
            <HeadlineSequence
              writingSeconds={state.writing_seconds}
              onGo={() => act(() => advance(id, state.phase.code))}
            />
          )}
          {lookingBack && phaseShown.code === "04" && (
            <>
              <Kicker tone="dim">Notes written</Kicker>
              <ul className="rows" aria-label="Notes written">
                {state.contributors.map((c) => (
                  <li key={c.id}>
                    <span>{c.name}</span>
                    <span>{c.notes_written ?? "Joined later"}</span>
                  </li>
                ))}
              </ul>
              <WritingRules />
            </>
          )}
          {!lookingBack && writing && (
            <WritingLive
              contributors={state.contributors}
              secondsLeft={secondsLeft}
              writingSeconds={state.writing_seconds}
              promptAt={state.prompt_at_seconds_left}
            />
          )}
          {round && (
            <Sharing
              round={round}
              onNext={() => act(() => nextSpeaker(id, round.turn))}
              onOwnerReplied={() => act(() => ownerReplied(id))}
              readOnly={lookingBack}
            />
          )}
          {board && <ConsoleBoard board={board} actions={boardActions} readOnly={lookingBack} />}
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
              readOnly={lookingBack}
            />
          )}
          {closing && (
            <ConsoleClosingPanel
              decisionName={state.decision_name}
              closing={closing}
              items={state.correction?.items ?? []}
              metrics={state.metrics}
              onPrint={() => act(() => printEdition(id))}
            />
          )}
          {!lookingBack && hasAdvance && live === "05" && (
            <Kicker tone="dim">{`Next · ${following.code} ${following.name}`}</Kicker>
          )}
          {!lookingBack && hasAdvance && (
            <Button
              variant={roundOn ? "secondary" : "primary"}
              disabled={blockedBy.length > 0}
              onClick={() => act(() => advance(id, state.phase.code))}
            >
              {live === "02" ? (
                <>
                  Show the headline <span aria-hidden="true">→</span>
                </>
              ) : live === "04" ? (
                "Go on the record"
              ) : live === "05" ? (
                "Put it together"
              ) : (
                `Advance to ${following.code} ${following.name}`
              )}
            </Button>
          )}
          {!lookingBack && hasAdvance && writing && (
            <p className="hint">{writingOverCaption(state.writing_seconds)}</p>
          )}
          {!lookingBack &&
            blockedBy.map((hint) => (
              <p key={hint} className="hint">
                {hint}
              </p>
            ))}
          <p className="actions">
            {previous && !printed && (
              <Button variant="secondary" onClick={() => lookAt(previous.code)}>
                Previous phase
              </Button>
            )}
            {lookingBack && (
              <>
                {next && (
                  <Button variant="secondary" onClick={() => lookAt(next.code)}>
                    Next phase
                  </Button>
                )}
                <Button variant="primary" onClick={() => setViewing(null)}>
                  Back to live: {live} {state.phase.name}
                </Button>
              </>
            )}
          </p>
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
              {state.confidence_sealed}/{state.confidence_expected} confidence sealed
            </p>
          )}
          {writing && (
            <RoomTotal contributors={state.contributors} promptSent={secondsLeft <= state.prompt_at_seconds_left} />
          )}
          <Kicker tone="dim">{printed ? "Who took part" : "Contributors · arrivals"}</Kicker>
          <ul className="rows room">
            {state.contributors.map((c) => (
              <li key={c.id}>
                <span>
                  {c.name}
                  <span className="hint"> · {c.email}</span>
                  {c.owner && <span className="hint"> · Owner</span>}
                  {c.removed && <span className="hint"> · Removed</span>}
                </span>
                {!printed && (
                  <span className="actions">
                    {ownerPhase && !c.owner && (
                      <Button
                        variant="secondary"
                        className="ae-btn-icon"
                        aria-label={`Mark ${c.name} as the owner`}
                        title={`Mark ${c.name} as the owner`}
                        onClick={() => act(() => markOwner(id, c.id))}
                      >
                        <StarIcon />
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      className="ae-btn-icon"
                      aria-label={`New rejoin code for ${c.name}`}
                      title={`New rejoin code for ${c.name}`}
                      onClick={() => newRejoinCode(c.id)}
                    >
                      <KeyIcon />
                    </Button>
                    <Button
                      variant="secondary"
                      className="ae-btn-icon"
                      aria-label={`Remove ${c.name}`}
                      title={`Remove ${c.name}`}
                      onClick={() => act(() => removeContributor(id, c.id))}
                    >
                      <CrossIcon />
                    </Button>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </>
  );
}
