import { useEffect, useState } from "react";

import { formatEditionDay } from "./headline";
import {
  addMonths,
  canAcknowledge,
  checks,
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

function StoryBar() {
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

/** Step 2: the owner names the decision and its dates, and the checks say when it's ready to save. */
export function Story() {
  const [draft, setDraft] = useState<Draft>(loadDraft);
  useEffect(() => saveDraft(draft), [draft]);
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
      <StoryBar />
      <StepTrack steps={ownerSteps(1)} className="story-track" />
      <main className="story">
        <div className="story-form">
          <div className="story-intro">
            <Kicker>Test your decision · CTA 1</Kicker>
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
          <div className="story-gate">
            {gate ? (
              <Button variant="primary" arrow disabled>
                Save the story
              </Button>
            ) : (
              <Button variant="primary" arrow href={ACCOUNT}>
                Save the story
              </Button>
            )}
            <p
              className={
                gate ? "story-gate-text site-accent" : "story-gate-text"
              }
            >
              {gate ?? "Ready. Next, save it to an account."}
            </p>
            <p className="story-small">
              Your answers stay in this browser until you save.
            </p>
          </div>
        </aside>
      </main>
    </div>
  );
}
