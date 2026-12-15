import { type FormEvent, useEffect, useState } from "react";

import {
  ApiError,
  type EditionSummary,
  type JoinedPhoneState,
  type PhoneState,
  type PastEdition,
  getEdition,
  join,
  listEditions,
  phoneState,
  primeCsrf,
} from "./api";
import { Edition } from "./edition";
import { OFF_THE_RECORD, failureHeadline, formatEditionDate } from "./headline";
import { PHASE_VIEWS, hasPhaseData } from "./phases";
import type { PhoneAct as Act, PhoneChrome } from "./phases/types";
import { usePoll } from "./poll";
import { tabTitle, useTabTitle } from "./title";
import { Button, Field, Kicker, Masthead, Title } from "./ui";

export const FILLED_FROM_LINK = "✓ Filled from your link";
export const NAME_SHOWN_ON_RECORD = "Shown next to what you share on the record.";
export const JOIN_REASSURANCES = [
  "No account. Nothing to install.",
  "Off the record first. Only you can see your notes.",
  "Totals only. Your ratings are never shown on their own.",
];
export const OWNER_WELCOME_KICKER = "You're in · owner";
export const ownerWelcomeTitle = (name: string) => `Hi ${name}. Today you go last.`;
export const OWNER_SAME_SCREENS = "Same screens as everyone else. In every round, your turn comes after all contributors.";
export const OWNER_PLEDGE_KICKER = "Your pledge";
export const OWNER_PLEDGE = "I'll go last. I won't rebut until the round ends.";
export const OWNER_PLEDGE_SEEN = "Contributors see you've agreed. Replies stay locked while others are on the record.";
export const OWNER_ORDER_KICKER = "Order on the record";
export const OWNER_ORDER_YOU = "You";
export const OWNER_RATINGS_PRIVATE = "Your ratings are private too.";
export const OWNER_RATINGS_COUNT = "Even on your own plan, they count only in room totals.";
export const READ_THE_STORY = "Read the story";
export const ON_THE_LIST = (name: string) => `You're on the list, ${name}.`;
export const LET_IN_SOON = "The facilitator will let you in.";
export const LATE_EDITION = (name: string) => `Late edition · ${name}`;
export const CATCH_UP_TITLE = (name: string) => `You're in, ${name}.`;
export const CATCH_UP_HEADLINE = "The facilitator has just read the headline. Here's the 30-second catch-up.";
export const CATCH_UP_WRITING = "Off the record has started. Here's the 30-second catch-up.";
export const CONFIDENCE_MISSED = "Missed. That's fine. Every reason you write still counts.";
export const CAUGHT_UP = "I'm caught up";
export const RECONNECTING = "Reconnecting brings you back here with your list intact.";

/** The code in a join link (/join/?code=...), or "". */
function linkCode(): string {
  return new URLSearchParams(window.location.search).get("code") ?? "";
}

/** `rejoined`: the place was taken back with its rejoin code. */
type OnJoined = (state: PhoneState, rejoined?: boolean) => void;

function JoinForm({ onJoined, title }: { onJoined: OnJoined; title: string }) {
  const [code, setCode] = useState(linkCode);
  // The code is still the link's own until the person edits it.
  const [codeFromLink, setCodeFromLink] = useState(() => linkCode() !== "");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  // Asked for once the email turns out to have a place, so the person can take it back.
  const [askRejoinCode, setAskRejoinCode] = useState(false);
  const [rejoinCode, setRejoinCode] = useState("");
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    try {
      onJoined(await join(code, name, email, askRejoinCode ? rejoinCode : undefined), askRejoinCode);
    } catch (e) {
      if (e instanceof ApiError && e.needsRejoinCode) setAskRejoinCode(true);
      setError((e as Error).message);
    }
  }

  return (
    <form onSubmit={onSubmit}>
      <Title>{title}</Title>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      <Field
        label="Code"
        id="code"
        autoCapitalize="characters"
        hint={codeFromLink ? FILLED_FROM_LINK : undefined}
        value={code}
        onChange={(e) => {
          setCode(e.target.value);
          setCodeFromLink(false);
        }}
      />
      <Field
        label="Your name"
        id="name"
        autoComplete="given-name"
        hint={NAME_SHOWN_ON_RECORD}
        maxLength={40}
        value={name}
        onChange={(e) => setName(e.target.value)}
      />
      <Field
        label="Your email"
        id="email"
        type="email"
        autoComplete="email"
        maxLength={254}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      {askRejoinCode && (
        <Field
          label="Rejoin code"
          id="rejoin-code"
          autoCapitalize="characters"
          autoComplete="off"
          maxLength={6}
          value={rejoinCode}
          onChange={(e) => setRejoinCode(e.target.value)}
        />
      )}
      <Button variant="primary" type="submit">
        Join
      </Button>
      {JOIN_REASSURANCES.map((line) => (
        <p key={line} className="hint">
          {line}
        </p>
      ))}
    </form>
  );
}

/** One past edition, fetched when chosen, in the same shape the printed phone shows. */
function PastEditionView({ id, onBack }: { id: number; onBack: () => void }) {
  const { data, error } = useEdition(id);
  return (
    <>
      <Button variant="secondary" onClick={onBack}>
        Back
      </Button>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {data && (
        <>
          <Kicker tone="dim">{formatEditionDate(data.edition_date)}</Kicker>
          <Edition
            decisionName={data.decision_name}
            closing={{ call: data.call, totals: data.totals }}
            items={data.items.map((item) => ({ ...item, pieces: [], missing: [] }))}
          />
        </>
      )}
    </>
  );
}

function useEdition(id: number) {
  const [data, setData] = useState<PastEdition>();
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    getEdition(id).then(setData, (e: Error) => setError(e.message));
  }, [id]);
  return { data, error };
}

/** The printed editions this person took part in: a list by decision and date, and one chosen. */
function YourEditions({ editions, onClose }: { editions: EditionSummary[]; onClose: () => void }) {
  const [chosen, setChosen] = useState<number | null>(null);
  if (chosen !== null) return <PastEditionView id={chosen} onBack={() => setChosen(null)} />;
  return (
    <>
      <Button variant="secondary" onClick={onClose}>
        Back
      </Button>
      <Title>Your editions</Title>
      <ul className="rows" aria-label="Your editions">
        {editions.map((e) => (
          <li key={e.id}>
            <Button variant="secondary" onClick={() => setChosen(e.id)}>
              {e.decision_name} · {formatEditionDate(e.edition_date)}
            </Button>
          </li>
        ))}
      </ul>
    </>
  );
}

/** The editions list, fetched on load and again when this press day prints; never polled. */
function useEditions(printed: boolean): EditionSummary[] {
  const [editions, setEditions] = useState<EditionSummary[]>([]);
  useEffect(() => {
    // A browser whose place moved holds no contributor, so has no list: no button.
    listEditions().then(setEditions, () => setEditions([]));
  }, [printed]);
  return editions;
}

function EditionsButton({ count, onOpen }: { count: number; onOpen: () => void }) {
  if (count === 0) return null;
  return (
    <Button variant="secondary" onClick={onOpen}>
      Your editions ({count})
    </Button>
  );
}

/** 02's first screen for the plan's owner: they go last, and their ratings are private too.
 * `order` is the room their pre-mortem planned, when the press day was opened from one. */
function OwnerWelcome({ name, order, onRead }: { name: string; order: string[] | null; onRead: () => void }) {
  return (
    <>
      <Kicker>{OWNER_WELCOME_KICKER}</Kicker>
      <Title>{ownerWelcomeTitle(name)}</Title>
      <p>{OWNER_SAME_SCREENS}</p>
      <Kicker>{OWNER_PLEDGE_KICKER}</Kicker>
      <p>{OWNER_PLEDGE}</p>
      <p className="hint">{OWNER_PLEDGE_SEEN}</p>
      {order && (
        <section>
          <Kicker>{OWNER_ORDER_KICKER}</Kicker>
          <ol className="owner-order" aria-label={OWNER_ORDER_KICKER}>
            {[...order, OWNER_ORDER_YOU].map((who, i) => (
              <li key={i} className={i === order.length ? "owner-order-you" : undefined}>
                {who}
              </li>
            ))}
          </ol>
        </section>
      )}
      <section className="ae-paper">
        <p className="label">{OWNER_RATINGS_PRIVATE}</p>
        <p className="hint">{OWNER_RATINGS_COUNT}</p>
      </section>
      <Button variant="primary" onClick={onRead}>
        {READ_THE_STORY}
      </Button>
    </>
  );
}

/** Whether the phase is one the catch-up is for: 03, or 04 while there is writing time left. */
function catchUpPhase(state: JoinedPhoneState): boolean {
  return state.phase.code === "03" || (state.phase.code === "04" && (state.seconds_left ?? 0) > 0);
}

/** What a late or returning contributor missed, and what comes next, before the phase's own screen. */
function CatchUp({ state, late, onDone }: { state: JoinedPhoneState; late: boolean; onDone: () => void }) {
  const [readStory, setReadStory] = useState(false);
  const writing = state.phase.code === "04";
  return (
    <>
      {late && <Kicker tone="dim">{LATE_EDITION(state.name)}</Kicker>}
      <Title standfirst={writing ? CATCH_UP_WRITING : CATCH_UP_HEADLINE}>{CATCH_UP_TITLE(state.name)}</Title>
      <ol className="catch-up" aria-label="Catch-up">
        <li>
          <div className="catch-up-row">
            <p>
              <strong>The story</strong> <span className="hint">· {state.decision_name}</span>
            </p>
            <Button variant="secondary" aria-expanded={readStory} onClick={() => setReadStory(!readStory)}>
              Read
            </Button>
          </div>
          {readStory && <p className="story">{state.story}</p>}
        </li>
        <li>
          <p>
            <strong>The headline</strong>
          </p>
          <p className="ae-paper catch-up-headline">{failureHeadline(state.decision_name)}</p>
        </li>
        <li>
          <p>
            <strong>Opening confidence</strong>
          </p>
          <p className="hint">{state.confidence_sealed ? "Sealed." : CONFIDENCE_MISSED}</p>
        </li>
      </ol>
      <section className="ae-paper">
        <Kicker>{writing ? "Now · Off the record" : "Next · Off the record"}</Kicker>
        {writing ? (
          <p>{OFF_THE_RECORD}</p>
        ) : (
          <p>
            When the facilitator starts Off the record, write every reason it failed, alone and without talking.
            Halfway through you'll get a prompt about what <em>we</em> did.
          </p>
        )}
      </section>
      <Button variant="primary" block onClick={onDone}>
        {CAUGHT_UP}
      </Button>
      <p role="status" className="if-you-drop">
        <span className="if-you-drop-tag">If you drop</span> {RECONNECTING}
      </p>
    </>
  );
}

interface JoinedProps {
  initial: PhoneState;
  /** This browser took the place back with its rejoin code. */
  rejoined: boolean;
  onJoined: OnJoined;
  /** Show the join form; the place stays on the server, so a reload comes back to it. */
  onJoinAnother: () => void;
}

function Joined({ initial, rejoined, onJoined, onJoinAnother }: JoinedProps) {
  const { data, lost, replace } = usePoll(phoneState);
  const [error, setError] = useState<string | null>(null);
  const state = data ?? initial;

  /** Run a write and show the state it returns; false, with the reason shown, if it was refused. */
  const act: Act = async (action) => {
    setError(null);
    try {
      replace(await action());
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    }
  };

  useTabTitle(state.moved || state.removed ? undefined : tabTitle(state.decision_name));

  if (state.moved) {
    return (
      <>
        <p role="status" className="error">
          You rejoined on another device
        </p>
        <JoinForm onJoined={onJoined} title="Join the press day" />
      </>
    );
  }
  if (state.removed) {
    return (
      <>
        <p role="status" className="error">
          The facilitator removed you from this press day.
        </p>
        <JoinForm onJoined={onJoined} title="Join another press day" />
      </>
    );
  }
  const lostConnection = lost && (
    <p role="alert" className="error">
      Lost connection. Scan the new code on the shared screen, then rejoin with your email and code{" "}
      {state.rejoin_code}.
    </p>
  );
  const alert = error && (
    <p role="alert" className="error">
      {error}
    </p>
  );
  const joinedAs = <p className="signed-in">Joined as {state.name}</p>;
  return (
    <InThePressDay
      state={state}
      initial={initial}
      rejoined={rejoined}
      act={act}
      chrome={{ lostConnection, alert, joinedAs }}
      onJoinAnother={onJoinAnother}
    />
  );
}

interface InThePressDayProps {
  state: JoinedPhoneState;
  initial: PhoneState;
  rejoined: boolean;
  act: Act;
  /** The footer is added here, since it holds the editions button. */
  chrome: Omit<PhoneChrome, "footer">;
  onJoinAnother: () => void;
}

/** What a phone in the press day shows: its past editions, the printed edition, the waiting list,
 * the catch-up, the owner's welcome, or the phase's own view. */
function InThePressDay({ state, initial, rejoined, act, chrome, onJoinAnother }: InThePressDayProps) {
  const { lostConnection, alert, joinedAs } = chrome;
  // Remembered for the page's life only, so a reload or a rejoin shows the catch-up again.
  const [caughtUp, setCaughtUp] = useState(false);
  // Someone back on their rejoin code in time for the catch-up gets it, even if they came on time.
  const [rejoinedForCatchUp] = useState(
    () => rejoined && !initial.removed && !initial.moved && catchUpPhase(initial),
  );
  const editions = useEditions(state.closing?.printed === true);
  const [showEditions, setShowEditions] = useState(false);
  // The owner's welcome is read once per marking: unmarked, and marked again, it shows again.
  const [readWelcome, setReadWelcome] = useState(false);
  useEffect(() => {
    if (!state.owner) setReadWelcome(false);
  }, [state.owner]);

  if (showEditions) {
    return <YourEditions editions={editions} onClose={() => setShowEditions(false)} />;
  }
  const editionsButton = <EditionsButton count={editions.length} onOpen={() => setShowEditions(true)} />;
  if (state.closing?.printed) {
    // The press day is over: its codes are gone, and there is nothing left to rejoin.
    return (
      <>
        <Kicker>
          Phase {state.phase.code} · {state.phase.name}
        </Kicker>
        <Edition decisionName={state.decision_name} closing={state.closing} items={state.correction?.items ?? []} />
        {joinedAs}
        <p>
          <a
            href="/join/"
            onClick={(event) => {
              event.preventDefault();
              onJoinAnother();
            }}
          >
            Join another press day
          </a>{" "}
          {editionsButton}
        </p>
      </>
    );
  }
  const footer = (
    <>
      <p className="hint rejoin-code">Rejoin code: {state.rejoin_code}</p>
      <Button variant="secondary" onClick={onJoinAnother}>
        Join a different press day
      </Button>
      {editionsButton}
    </>
  );
  if (state.waiting) {
    return (
      <>
        {lostConnection}
        <Title standfirst={LET_IN_SOON}>{ON_THE_LIST(state.name)}</Title>
        {footer}
      </>
    );
  }
  if (!caughtUp && (state.joined_late || rejoinedForCatchUp) && catchUpPhase(state)) {
    return (
      <>
        {lostConnection}
        <CatchUp state={state} late={state.joined_late} onDone={() => setCaughtUp(true)} />
        {footer}
      </>
    );
  }
  if (state.phase.code === "02" && state.owner && !readWelcome) {
    return (
      <>
        {lostConnection}
        <OwnerWelcome name={state.name} order={state.owner_order} onRead={() => setReadWelcome(true)} />
        {footer}
      </>
    );
  }
  const PhaseView = hasPhaseData(state, state.phase.code) ? PHASE_VIEWS[state.phase.code]?.Phone : undefined;
  if (PhaseView) {
    return <PhaseView state={state} act={act} chrome={{ lostConnection, alert, footer, joinedAs }} />;
  }
  return (
    <>
      {lostConnection}
      <Kicker>Phase {state.phase.code}</Kicker>
      <Title>{state.phase.name}</Title>
      {/* A refusal that came as the phase moved on, such as an answer after the board was fixed. */}
      {alert}
      {joinedAs}
      {footer}
    </>
  );
}

export function Phone() {
  // undefined while checking whether this browser has already joined; null when it hasn't.
  const [joined, setJoined] = useState<PhoneState | null>();
  const [rejoined, setRejoined] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const onJoined: OnJoined = (state, withRejoinCode = false) => {
    setJoined(state);
    setRejoined(withRejoinCode);
  };

  useEffect(() => {
    primeCsrf()
      .then(phoneState)
      .then((state) => {
        // A link to another press day's code offers the join form, not the place this browser had.
        const code = linkCode().trim().toUpperCase();
        // A printed press day has no code left to match, and shows its edition whatever the link.
        const live = !state.removed && !state.moved && !state.closing?.printed;
        const elsewhere = live && code && code !== state.join_code;
        setJoined(elsewhere ? null : state);
      })
      .catch((e: Error) => (e instanceof ApiError && e.status === 404 ? setJoined(null) : setError(e.message)));
  }, []);

  return (
    <main className="page page-narrow">
      <Masthead />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {joined === null && <JoinForm onJoined={onJoined} title="Join the press day" />}
      {/* Keyed by press day, so joining another starts its polling afresh. */}
      {joined && (
        <Joined
          key={joined.removed ? "removed" : joined.moved ? "moved" : (joined.join_code ?? `printed-${joined.id}`)}
          initial={joined}
          rejoined={rejoined}
          onJoined={onJoined}
          onJoinAnother={() => setJoined(null)}
        />
      )}
    </main>
  );
}
