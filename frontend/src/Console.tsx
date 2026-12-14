import { type FormEvent, useCallback, useEffect, useState } from "react";

import { type BoardActions, ConsoleBoard } from "./Board";
import {
  ApiError,
  type ConsoleContributor,
  type ConsoleState,
  type PressDaySummary,
  acknowledgeLateJoin,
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
  printEdition,
  removeContributor,
  retitleItem,
  revealVotes,
  saveCorrection,
  workOn,
} from "./api";
import { ConsoleClosingPanel, ConsoleCorrection, READY_HINT, notReadyToPrint } from "./Correction";
import { formatCountdown, formatEditionDate } from "./headline";
import { PHASE_VIEWS } from "./phases";
import { type Check, byCheckOrder } from "./phases/types";
import { usePoll } from "./poll";
import { CrossIcon, KeyIcon, StarIcon } from "./RoomIcons";
import { tabTitle, useTabTitle } from "./title";
import { ConsoleVotePanel } from "./Vote";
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

/** Under 04's advance: the phones stop by themselves, the round doesn't start by itself. */
export function writingOverCaption(writingSeconds: number): string {
  return `Phones show “Writing time is over” at ${formatCountdown(writingSeconds)}. You still start the round.`;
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
  const PhaseView = PHASE_VIEWS[phaseShown.code]?.Console;
  const board = phaseShown.code === "06b" ? state.board : null;
  const version = board?.version ?? 0;
  const vote = phaseShown.code === "07" ? state.vote : null;
  const correction = phaseShown.code === "08" ? state.correction : null;
  const closing = phaseShown.code === "10" ? state.closing : null;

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
  function liveChecks(): Check[] {
    if (!state) return [];
    const found: Check[] = [];
    if (ownerNeeded) {
      found.push({ key: "owner", kind: "owner", row: <CheckRow banner level="needed" title="Mark the owner" /> });
    }
    if (notReady) {
      found.push({
        key: "L4",
        kind: "L4",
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
      const { phase, minutes } = state.over_time;
      const canMoveOn = hasAdvance && blockedBy.length === 0;
      found.push({
        key: "L3",
        kind: "L3",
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
    found.push(...(PHASE_VIEWS[live]?.consoleChecks?.({ id, state, act }) ?? []));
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
          <Kicker>Phase {phaseShown.code}</Kicker>
          <Title>{phaseShown.name}</Title>
          {lookingBack && <p className="hint">Looking back · read-only · as the press day is now</p>}
          {PhaseView && <PhaseView id={id} state={state} act={act} readOnly={lookingBack} />}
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
