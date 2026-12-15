import { useEffect, useState } from "react";

import {
  ApiError,
  createPreMortem,
  getPreMortem,
  type Owner,
  type PreMortem,
  primeCsrf,
  signedInOwner,
  updatePreMortem,
} from "./api";
import { formatEditionDay } from "./headline";
import { goTo } from "./navigate";
import { OwnerBar } from "./OwnerBar";
import { ReadOnly, storyLocked } from "./storyLock";
import { draftOf, storyOf } from "./ownerStory";
import {
  addMonths,
  canAcknowledge,
  checks,
  clearDraft,
  commitPassed,
  daysBetween,
  type Draft,
  datesOutOfOrder,
  gateText,
  loadDraft,
  longDay,
  NAME_MAX,
  passedCount,
  REASON_MAX,
  rollOut,
  saveDraft,
  shortDate,
  shortDay,
  type Status,
  STMT_MAX,
  SUCCESS_MAX,
  today,
  withFullStop,
} from "./storyDraft";
import {
  Button,
  CheckRow,
  Choices,
  Field,
  Headline,
  Kicker,
  ownerSteps,
  StepTrack,
} from "./ui";

const ACCOUNT = "/account/";
const SIGN_IN = "/sign-in/";
const HOME = "/home/";
const ROLL_OUT_REASON = "Testing how it's carried out.";

const CRITERIA: [string, string, boolean][] = [
  ["1", "Not committed", true],
  ["2", "Concrete", true],
  ["3", "Time to act", true],
  ["4", "Right room", false],
  ["5", "Neutral facilitator", false],
  ["6", "Owner goes last", false],
];

const STATUSES: { value: Status; label: string; sub: string }[] = [
  { value: "exploring", label: "Exploring", sub: "Options still open" },
  { value: "drafted", label: "Drafted", sub: "Written, not approved" },
  { value: "approved", label: "Approved", sub: "Not started" },
  { value: "committed", label: "Committed", sub: "Announced or underway" },
];

/** A signed-in owner's own bar; otherwise the invitation to sign in. */
function StoryBar({ owner, editing }: { owner?: Owner; editing: boolean }) {
  if (owner) {
    return <OwnerBar owner={owner}>{editing ? "· The story" : "· The story · Step 2 of 11"}</OwnerBar>;
  }
  return (
    <header className="site-bar">
      <a href="/" className="site-link">
        <span>
          Pre-Mortem <span className="site-dim">· The story · Step 2 of 11</span>
        </span>
      </a>
      <span className="site-nav">
        <span className="site-dim">No account yet</span>
        <a href={SIGN_IN} className="site-link site-ink">
          Sign in
        </a>
      </span>
    </header>
  );
}

/** The commitment and edition dates in date order, with today before both. */
function DateLine({ commit, horizon }: { commit: string; horizon: string }) {
  return (
    <p className="story-dateline" aria-hidden="true">
      <span>Today</span>
      <span className="site-accent">Edition {shortDay(horizon)}</span>
      <span>Commit {shortDay(commit)}</span>
    </p>
  );
}

/** Committed already: test the rollout instead, or keep the decision and say why. */
function HoldBox({
  draft,
  onRollOut,
  onReason,
  onAcknowledge,
}: {
  draft: Draft;
  onRollOut: () => void;
  onReason: (reason: string) => void;
  onAcknowledge: () => void;
}) {
  const [keeping, setKeeping] = useState(false);
  return (
    <div className="story-hold">
      <p className="story-hold-title">Already committed.</p>
      <p className="story-hold-text">People defend announced decisions. You can still test how you'll carry it out.</p>
      <div className="story-hold-choices">
        <button type="button" className="story-option" onClick={onRollOut}>
          <span className="story-option-label">
            Test how you'll carry it out
          </span>
          <span className="story-option-sub">
            Rewrites the sentence as “Roll out …”.
          </span>
        </button>
        <button
          type="button"
          className="story-option"
          aria-pressed={keeping}
          onClick={() => setKeeping(true)}
        >
          <span className="story-option-label">Keep it as it is</span>
          <span className="story-option-sub">
            Give a reason; your facilitator sees it.
          </span>
        </button>
      </div>
      {keeping && (
        <>
          <Field
            label="Why go ahead?"
            value={draft.reason}
            maxLength={REASON_MAX}
            placeholder="e.g. Testing the rollout, not the decision"
            onChange={(e) => onReason(e.target.value)}
          />
          <Button
            variant="fix"
            disabled={!canAcknowledge(draft.reason)}
            onClick={onAcknowledge}
          >
            Acknowledge
          </Button>
          <p className="story-small">
            Saved with the draft and shown to your facilitator.
          </p>
        </>
      )}
    </div>
  );
}

/** Save a signed-in owner's story: a new one goes on to its pledge, an edit back to its page. A
 * new story was the browser's draft, so that draft is done with. */
async function saveStory(draft: Draft, editing?: PreMortem): Promise<void> {
  await primeCsrf();
  if (editing) {
    await updatePreMortem(editing.id, storyOf(draft));
    goTo(`/pre-mortems/${editing.id}/`);
    return;
  }
  const created = await createPreMortem(storyOf(draft));
  clearDraft();
  goTo(`/pre-mortems/${created.id}/pledge/`);
}

/** Save, and what still stands in the way. Signed out, saving goes on to make the account. */
function StoryGate({
  gate,
  draft,
  owner,
  editing,
}: {
  gate: string | null;
  draft: Draft;
  owner?: Owner;
  editing?: PreMortem;
}) {
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSave() {
    setError(null);
    setBusy(true);
    try {
      await saveStory(draft, editing);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="story-gate">
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {gate || owner ? (
        <Button variant="primary" arrow disabled={gate !== null || busy} onClick={onSave}>
          Save the story
        </Button>
      ) : (
        <Button variant="primary" arrow href={ACCOUNT}>
          Save the story
        </Button>
      )}
      <p className={gate ? "story-gate-text site-accent" : "story-gate-text"}>
        {gate ?? (owner ? "Ready. Save it to your pre-mortems." : "Ready. Next, save it to an account.")}
      </p>
      {!owner && <p className="story-small">Your answers stay in this browser until you save.</p>}
    </div>
  );
}

/** The draft being written: a saved story's when editing one, else the one this browser keeps,
 * which every change is written back to. */
function useDraft(editing?: PreMortem) {
  const [draft, setDraft] = useState<Draft>(() => (editing ? draftOf(editing) : loadDraft()));
  useEffect(() => {
    if (!editing) saveDraft(draft);
  }, [draft, editing]);
  return [draft, setDraft] as const;
}

/** Step 2: the owner names the decision and its dates, and the checks say when it's ready to save.
 * Signed in (`owner`), it saves straight to their pre-mortems, or replaces the story of `editing`. */
export function Story({ owner, editing }: { owner?: Owner; editing?: PreMortem } = {}) {
  const [draft, setDraft] = useDraft(editing);
  const update = (change: Partial<Draft>) =>
    setDraft((d) => ({ ...d, ...change }));

  const now = today();
  const rows = checks(draft, now);
  const gate = gateText(rows);
  const name = draft.name.trim();
  const stmt = draft.stmt.trim();
  const commitOk = draft.commit !== "" && draft.commit > now;
  const passed = commitPassed(draft, now);
  const outOfOrder = datesOutOfOrder(draft);
  const plusThree = draft.commit ? addMonths(draft.commit, 3) : "";

  return (
    <div className="site">
      <StoryBar owner={owner} editing={editing !== undefined} />
      <StepTrack steps={ownerSteps(1)} className="story-track" />
      <ReadOnly locked={editing !== undefined && storyLocked(editing)}>
        <main className="story">
          <div className="story-form">
            <div className="story-intro">
              {!editing && <Kicker>Test your decision · CTA 1</Kicker>}
              <h1 className="story-title">
                Which story do you want to <em>prevent?</em>
              </h1>
              <p className="story-standfirst">
                Start with what your team calls it. We check the first three
                criteria as you type.
              </p>
            </div>

            <ul aria-label="Criteria" className="story-criteria">
              {CRITERIA.map(([n, label, here]) => (
                <li
                  key={n}
                  className={
                    here ? "story-criterion-here" : "story-criterion-later"
                  }
                >
                  <span className="story-criterion-num">{n}</span>
                  <span className="story-criterion-name">{label}</span>
                  <span className="story-criterion-when">
                    {here ? "Checked here" : "Later"}
                  </span>
                </li>
              ))}
            </ul>

            <Field
              label="What does your team call it?"
              hint="Short. Used in headlines."
              display
              showCount
              maxLength={NAME_MAX}
              placeholder="e.g. Usage-based pricing launch"
              value={draft.name}
              onChange={(e) => update({ name: e.target.value })}
            />

            <figure
              aria-label="The front page contributors will see"
              className="story-front"
            >
              <p className="story-front-head">
                <span>The Advance Edition</span>
                <span>
                  {draft.horizon
                    ? formatEditionDay(draft.horizon)
                    : "[edition date]"}
                </span>
              </p>
              <Headline name={name || "[name]"} size="sm" as="p" />
              <p className="story-front-stmt">
                {stmt ? withFullStop(stmt) : "[the decision, in one sentence]"}
              </p>
              <figcaption className="story-small">
                Contributors see this before they write. Locked once the session
                starts.
              </figcaption>
            </figure>

            <Field
              label="The decision, in one sentence"
              hint="What changes, for whom, and when."
              maxLength={STMT_MAX}
              placeholder="One sentence a stranger could picture"
              value={draft.stmt}
              onChange={(e) => update({ stmt: e.target.value })}
            />

            <Field
              multiline
              label="What does success look like?"
              hint="A number helps."
              maxLength={SUCCESS_MAX}
              placeholder="On the edition date, if it worked, what would be true?"
              value={draft.success}
              onChange={(e) => update({ success: e.target.value })}
            />

            <div className="story-dates">
              <Field
                type="date"
                label="Commitment date"
                invalid={passed || outOfOrder}
                hint={
                  passed
                    ? "That date has passed. If you've already committed, choose Committed above."
                    : `When it becomes hard to undo. ${commitOk ? `${daysBetween(now, draft.commit)} days from today.` : ""}`
                }
                value={draft.commit}
                onChange={(e) => update({ commit: e.target.value })}
              />
              <Field
                type="date"
                label="The edition date"
                invalid={outOfOrder}
                hint={
                  <>
                    The date the story is printed for.{" "}
                    <Button
                      variant="link"
                      className="story-plus"
                      onClick={() => {
                        if (plusThree) update({ horizon: plusThree });
                      }}
                    >
                      Use +3 months
                    </Button>
                  </>
                }
                value={draft.horizon}
                onChange={(e) => update({ horizon: e.target.value })}
              />
            </div>

            {outOfOrder && (
              <CheckRow
                level="needed"
                checkId="D5"
                title="The edition date is before you commit."
                hint={`The story would be dated ${longDay(draft.horizon)}, but you won't have committed until ${longDay(draft.commit)}. Pick an edition date after that.`}
                className="story-block"
              >
                <DateLine commit={draft.commit} horizon={draft.horizon} />
                <div className="story-actions">
                  <Button
                    variant="fix"
                    onClick={() => update({ horizon: plusThree })}
                  >
                    Set edition date to {shortDate(plusThree)}
                  </Button>
                  <Button
                    onClick={() =>
                      update({ commit: draft.horizon, horizon: draft.commit })
                    }
                  >
                    Swap the dates
                  </Button>
                </div>
              </CheckRow>
            )}

            <div className="story-status">
              <span id="story-status-label" className="story-label">
                Where is the decision now?
              </span>
              <Choices
                labelledBy="story-status-label"
                className="story-statuses"
                value={draft.status ?? undefined}
                choices={STATUSES.map((s) => ({
                  value: s.value,
                  label: (
                    <>
                      <span className="story-option-label">{s.label}</span>
                      <span className="story-option-sub">{s.sub}</span>
                    </>
                  ),
                }))}
                onChange={(status) => update({ status, acked: false })}
              />
            </div>
          </div>

          <aside aria-label="Before we go to print" className="story-checks">
            <div className="story-checks-head">
              <h2 className="story-checks-title">Before we go to print</h2>
              <span className="story-count">{passedCount(rows)} of 8</span>
            </div>
            {rows.map((row) => (
              <CheckRow
                key={row.id}
                level={row.level}
                title={row.title}
                hint={row.hint}
                checkId={row.id}
              />
            ))}
            {draft.status === "committed" && !draft.acked && (
              <HoldBox
                draft={draft}
                onRollOut={() =>
                  update({
                    stmt: rollOut(draft.stmt),
                    acked: true,
                    reason: ROLL_OUT_REASON,
                  })
                }
                onReason={(reason) => update({ reason })}
                onAcknowledge={() => update({ acked: true })}
              />
            )}
            <StoryGate gate={gate} draft={draft} owner={owner} editing={editing} />
          </aside>
        </main>
      </ReadOnly>
    </div>
  );
}

/** /story/: the story form, signed in or not. Until the check returns it is the signed-out form,
 * which it stays if the check fails. */
export function NewStory() {
  const [owner, setOwner] = useState<Owner | undefined>(undefined);
  useEffect(() => {
    let live = true;
    signedInOwner().then(
      (me) => {
        if (live && me.username !== null) setOwner(me);
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, []);
  return <Story owner={owner} />;
}

type Editing =
  | { state: "loading" }
  | { state: "not found" }
  | { state: "ready"; owner: Owner; preMortem: PreMortem };

/** /pre-mortems/<id>/edit/: the form, filled in from the saved story. */
export function EditStory({ id }: { id: number }) {
  const [loaded, setLoaded] = useState<Editing>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    Promise.all([signedInOwner(), getPreMortem(id)]).then(
      ([owner, preMortem]) => {
        if (live) setLoaded({ state: "ready", owner, preMortem });
      },
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) goTo(SIGN_IN);
        else if (e instanceof ApiError && e.status === 404) setLoaded({ state: "not found" });
        else setError((e as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);

  if (loaded.state === "ready") return <Story owner={loaded.owner} editing={loaded.preMortem} />;
  return (
    <div className="site">
      <main className="story">
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loaded.state === "not found" && (
          <div className="story-intro">
            <p role="alert">not found</p>
            <Button variant="link" href={HOME}>
              Go to your pre-mortems
            </Button>
          </div>
        )}
      </main>
    </div>
  );
}
