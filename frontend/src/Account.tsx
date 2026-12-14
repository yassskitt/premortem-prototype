import { type FormEvent, useEffect, useState } from "react";

import { createOwner, primeCsrf } from "./api";
import { formatEditionDate } from "./headline";
import { goTo } from "./navigate";
import {
  clearDraft,
  type Draft,
  isReady,
  loadDraft,
  shortDate,
  type Status,
  today,
  withFullStop,
} from "./storyDraft";
import { Button, Field, Headline, Kicker, ownerSteps, StepTrack } from "./ui";

const STORY = "/story/";
const SIGN_IN = "/sign-in/";

const STATUS_LABEL: Record<Status, string> = {
  exploring: "Exploring",
  drafted: "Drafted",
  approved: "Approved",
  committed: "Committed",
};

/** The draft under the API's names. Only a committed story carries a reason. A draft with no
 * status is sent as it is, and the server's refusal says what to fix. */
function storyOf(draft: Draft) {
  const { status } = draft;
  return {
    name: draft.name,
    decision: draft.stmt,
    success: draft.success,
    commitment_date: draft.commit,
    edition_date: draft.horizon,
    status,
    committed_reason: status === "committed" ? draft.reason : "",
  };
}

function AccountBar() {
  return (
    <header className="site-bar">
      <a href="/" className="site-link">
        <span>
          Pre-Mortem <span className="site-dim">· Step 3 of 11</span>
        </span>
      </a>
      <span className="site-nav">
        <span className="site-dim">Have an account?</span>
        <a href={SIGN_IN} className="site-link site-ink">
          Sign in
        </a>
      </span>
    </header>
  );
}

/** Grey bars where press day will write: they stand for text, so screen readers skip them. */
function Lines({ count, numbered }: { count: number; numbered?: boolean }) {
  return (
    <span className="account-lines" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="account-line">
          {numbered ? <span className="account-line-num">{i + 1}</span> : <span className="account-line-dot" />}
          <span className="account-line-bar" />
        </span>
      ))}
    </span>
  );
}

/** The draft as the Advance Edition will print it, with what press day still has to write. */
function DraftCard({ draft }: { draft: Draft }) {
  return (
    <article aria-label="Your draft" className="account-card">
      <p className="story-front-head">
        <span>The Advance Edition · draft</span>
        <span>{formatEditionDate(draft.horizon)}</span>
      </p>
      <Headline name={draft.name.trim()} size="sm" as="h2" />
      <p className="story-front-stmt">{withFullStop(draft.stmt)}</p>
      <div className="account-success">
        <Kicker tone="ink">Success looks like</Kicker>
        <p>{draft.success.trim()}</p>
      </div>
      <dl className="account-facts">
        <div>
          <dt>Commitment</dt>
          <dd>{shortDate(draft.commit)}</dd>
        </div>
        <div>
          <dt>Edition date</dt>
          <dd>{shortDate(draft.horizon)}</dd>
        </div>
        <div>
          <dt>Status</dt>
          <dd>{draft.status ? STATUS_LABEL[draft.status] : "—"}</dd>
        </div>
      </dl>
      <section aria-label="Still to be written" className="account-later">
        <Kicker tone="ink">Still to be written · press day</Kicker>
        <div className="account-later-cols">
          <div>
            <p className="account-later-title">On the record</p>
            <Lines count={5} />
            <p className="story-small">Shared reasons, by name</p>
          </div>
          <div>
            <p className="account-later-title">The correction</p>
            <Lines count={3} numbered />
            <p className="story-small">Fix, owner, sign to watch</p>
          </div>
          <div>
            <p className="account-later-title">Your call</p>
            <ul className="account-calls">
              <li>Proceed</li>
              <li>Modify</li>
              <li>Reconsider</li>
            </ul>
            <p className="story-small">On the record, last</p>
          </div>
        </div>
      </section>
      <Button variant="link" href={STORY} className="account-edit">
        Edit the story
      </Button>
    </article>
  );
}

/** Step 3: the ready draft beside the form that creates the owner's account and saves it there. */
export function Account() {
  const [draft] = useState<Draft>(loadDraft);
  const ready = isReady(draft, today());
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!ready) goTo(STORY);
  }, [ready]);

  if (!ready) return null;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      const { pre_mortem } = await createOwner({ name, email, password, story: storyOf(draft) });
      clearDraft();
      goTo(`/pre-mortems/${pre_mortem.id}/pledge/`);
    } catch (e) {
      setPassword("");
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <div className="site">
      <AccountBar />
      <StepTrack steps={ownerSteps(2)} className="story-track" />
      <main className="story account">
        <div className="account-draft">
          <div className="story-intro">
            <Kicker tone="ink">✓ Ready to print · 8 of 8</Kicker>
            <h1 className="story-title">
              Your story is ready. <em>Save it to keep going.</em>
            </h1>
          </div>
          <DraftCard draft={draft} />
          <p className="account-note">Only you and your facilitator need accounts. Contributors join with a code.</p>
        </div>

        <form className="account-form" aria-labelledby="account-form-title" onSubmit={onSubmit}>
          <h2 id="account-form-title" className="story-checks-title">
            Create your account
          </h2>
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Field
            label="Your name"
            hint="Shown to contributors as the owner."
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Field
            label="Work email"
            hint="Your sign-in. We never send email."
            type="email"
            autoComplete="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
          <Field
            label="Password"
            hint="At least 8 characters."
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <Button variant="primary" arrow type="submit" disabled={busy}>
            Create account
          </Button>
          <p className="story-small account-next">Next: your owner pledge.</p>
        </form>
      </main>
    </div>
  );
}
