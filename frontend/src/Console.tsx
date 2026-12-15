import { type FormEvent, useCallback, useEffect, useState } from "react";

import {
  ApiError,
  type ConsoleContributor,
  type ConsoleState,
  type Phase,
  type PressDaySummary,
  acknowledgeLateJoin,
  admitContributor,
  advance,
  closeRound,
  consoleState,
  createPressDay,
  issueRejoinCode,
  listPressDays,
  markOwner,
  removeContributor,
  workOn,
} from "./api";
import { formatCountdown, formatEditionDate } from "./headline";
import { PHASE_VIEWS } from "./phases";
import { type Check, type ConsoleAct, byCheckOrder } from "./phases/types";
import { usePoll } from "./poll";
import { CrossIcon, KeyIcon, StarIcon } from "./RoomIcons";
import { tabTitle, useTabTitle } from "./title";
import {
  Button,
  CheckRow,
  Field,
  Kicker,
  PhaseStrip,
  SUCCESS_LOOKS_LIKE,
  Title,
} from "./ui";

/** The day an edition printed, in the facilitator's own time zone. */
function printedDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { dateStyle: "medium" });
}

export const OPTIONAL = "Optional";
/** L1's explainer: before writing ends a late joiner can still add to the round on the record. */
export const LET_IN_BEFORE_WRITING = "Missed the confidence rating before. Joining now adds them to the round on the record.";
export const LET_IN_AFTER_WRITING = "Missed the confidence rating and Off the record. Joining now lets them follow from here.";
export const RECOGNISED_OWNER = "Recognised by their account email.";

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

/** The clock as the tab shows it: m:ss, "Time's up" at zero, nothing when the phase has none. */
function clockInTab(secondsLeft: number | null): string {
  if (secondsLeft === null) return "";
  return secondsLeft === 0 ? "Time's up" : formatCountdown(secondsLeft);
}

/** Advance and what goes with it, for the live phase: the next phase's kicker, the button, its
 * caption and why it can't move on yet. */
function AdvanceBar({ state, following, act }: { state: ConsoleState; following: Phase; act: ConsoleAct }) {
  const view = PHASE_VIEWS[state.phase.code];
  const { blocked_by } = state.advance;
  const next = `Next · ${following.code} ${following.name}`;
  const Above = view?.AdvanceAbove;
  const caption = view?.advanceCaption?.(state);
  return (
    <>
      {view?.advanceNextKicker && <Kicker tone="dim">{next}</Kicker>}
      {Above && <Above state={state} next={next} />}
      <Button
        variant={blocked_by.length > 0 ? "secondary" : "primary"}
        disabled={!state.advance.allowed}
        onClick={() => act(() => advance(state.id, state.phase.code))}
      >
        {view?.advanceLabel ?? `Advance to ${following.code} ${following.name}`}
      </Button>
      {caption != null && <p className="hint">{caption}</p>}
      {blocked_by.map((hint) => (
        <p key={hint} className="hint">
          {hint}
        </p>
      ))}
    </>
  );
}

/** The phase's kicker and title: its action title where the registry gives one, else its name. */
function PhaseHeading({ phase }: { phase: Phase }) {
  const view = PHASE_VIEWS[phase.code];
  if (view?.title === undefined) {
    return (
      <>
        <Kicker>Phase {phase.code}</Kicker>
        <Title>{phase.name}</Title>
      </>
    );
  }
  return (
    <Title kicker={`${phase.code} · ${phase.name}`} standfirst={view.intro}>
      {view.title}
    </Title>
  );
}

export const UNLISTED = "joined with the code but isn't a listed contributor.";

interface ConsoleSidebarProps {
  state: ConsoleState;
  id: number;
  act: ConsoleAct;
  issued: { name: string; code: string } | null;
  onNewRejoinCode: (contributorId: number) => void;
  ownerPhase: boolean;
}

/** The console's aside: who is here, how to join, and a row per contributor with its actions. */
function ConsoleSidebar({ state, id, act, issued, onNewRejoinCode, ownerPhase }: ConsoleSidebarProps) {
  const printed = state.printed_at !== null;
  const writing = state.phase.code === "04";
  const secondsLeft = state.seconds_left ?? 0;
  return (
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
              {ownerPhase && c.id === state.recognised_owner && (
                <span className="hint"> · {RECOGNISED_OWNER}</span>
              )}
              {c.removed && <span className="hint"> · Removed</span>}
              {c.unlisted && <span className="unlisted-line">{c.name} {UNLISTED}</span>}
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
                {c.unlisted && (
                  <Button
                    variant="secondary"
                    aria-label={`Admit ${c.name}`}
                    onClick={() => act(() => admitContributor(id, c.id))}
                  >
                    Admit
                  </Button>
                )}
                <Button
                  variant="secondary"
                  className="ae-btn-icon"
                  aria-label={`New rejoin code for ${c.name}`}
                  title={`New rejoin code for ${c.name}`}
                  onClick={() => onNewRejoinCode(c.id)}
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
  );
}

interface LookBackActionsProps {
  state: ConsoleState;
  phaseShown: Phase;
  viewing: string | null;
  /** Steps the look back to a phase; the live phase ends it. */
  onLookAt: (code: string) => void;
}

/** Previous phase, and while looking back, Next phase and the way back to the live one. */
function LookBackActions({ state, phaseShown, viewing, onLookAt }: LookBackActionsProps) {
  const order = state.phases.map((p) => p.code);
  const previous = state.phases[order.indexOf(phaseShown.code) - 1];
  const next = state.phases[order.indexOf(phaseShown.code) + 1];
  return (
    <p className="actions">
      {previous && state.printed_at === null && (
        <Button variant="secondary" onClick={() => onLookAt(previous.code)}>
          Previous phase
        </Button>
      )}
      {viewing !== null && (
        <>
          {next && (
            <Button variant="secondary" onClick={() => onLookAt(next.code)}>
              Next phase
            </Button>
          )}
          <Button variant="primary" onClick={() => onLookAt(state.phase.code)}>
            Back to live: {state.phase.code} {state.phase.name}
          </Button>
        </>
      )}
    </p>
  );
}

interface OverTimeProps {
  state: ConsoleState;
  canMoveOn: boolean;
  onMoveOn: () => void;
  onCloseRound: () => void;
}

export const CLOSES_AFTER_PASS = "Round closes after this pass.";

/** L3: the live phase's overrun, with what is left of the correction before 08, and while the
 * sharing round is on, a way to close it after this pass. */
function OverTime({ state, canMoveOn, onMoveOn, onCloseRound }: OverTimeProps) {
  const { phase, minutes, correction_minutes: left } = state.over_time!;
  const round = state.round?.over === false ? state.round : null;
  const hint = [
    state.advance.blocked_by[0],
    round?.last_pass && CLOSES_AFTER_PASS,
    left && `The correction has ${left.left} of ${left.of} minutes left if you close now.`,
  ].filter(Boolean);
  return (
    <CheckRow
      banner
      level="note"
      checkId="L3"
      title={`${phase.name} is ${minutes} ${minutes === 1 ? "minute" : "minutes"} over`}
      hint={hint.length > 0 && hint.join(" ")}
      action={
        // Advance waits for the round to end, so Move on never shows beside Close round.
        round && !round.last_pass ? (
          <Button variant="secondary" onClick={onCloseRound}>
            Close round
          </Button>
        ) : (
          canMoveOn && (
            <Button variant="solid" onClick={onMoveOn}>
              Move on
            </Button>
          )
        )
      }
    />
  );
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
  const PhaseView = PHASE_VIEWS[phaseShown.code]?.Console;

  /** Steps the look back to `code`; reaching the live phase ends it. */
  function lookAt(code: string) {
    setViewing(code === live ? null : code);
  }

  const hasAdvance = !!following && live !== "03";

  /** L4's action: back to the live 08, its item made the working one, and its first missing field focused. */
  function goTo(item: number, field: string) {
    setViewing(null);
    setFocusField(field);
    if (state?.correction?.working !== item) void act(() => workOn(id, item));
  }

  const checks = printed ? [] : liveChecks();

  /** Every open check, most urgent first: the banner shows the first. */
  function liveChecks(): Check[] {
    if (!state) return [];
    const found: Check[] = [];
    if (ownerNeeded) {
      found.push({ key: "owner", kind: "owner", row: <CheckRow banner level="needed" title="Mark the owner" /> });
    }
    for (const c of locked) {
      found.push({
        key: `locked-${c.id}`,
        kind: "locked",
        row: <CheckRow banner level="hold" title={`Wrong rejoin codes for ${c.name}`} />,
      });
    }
    const hidden = notNow.phase === live ? notNow.ids : [];
    for (const c of late.filter((c) => !c.late_acknowledged && !hidden.includes(c.id))) {
      found.push({
        key: `L1-${c.id}`,
        kind: "L1",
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
    if (state.over_time) {
      found.push({
        key: "L3",
        kind: "L3",
        row: (
          <OverTime
            state={state}
            canMoveOn={hasAdvance && state.advance.allowed}
            onMoveOn={() => act(() => advance(id, live))}
            onCloseRound={() => act(() => closeRound(id))}
          />
        ),
      });
    }
    found.push(...(PHASE_VIEWS[live]?.consoleChecks?.({ id, state, act, goTo }) ?? []));
    return byCheckOrder(found);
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
          <PhaseHeading phase={phaseShown} />
          {lookingBack && <p className="hint">Looking back · read-only · as the press day is now</p>}
          {PhaseView && <PhaseView id={id} state={state} act={act} boardAct={boardAct} readOnly={lookingBack} />}
          {!lookingBack && hasAdvance && <AdvanceBar state={state} following={following} act={act} />}
          <LookBackActions state={state} phaseShown={phaseShown} viewing={viewing} onLookAt={lookAt} />
        </section>
        <ConsoleSidebar
          state={state}
          id={id}
          act={act}
          issued={issued}
          onNewRejoinCode={newRejoinCode}
          ownerPhase={ownerPhase}
        />
      </div>
    </>
  );
}
