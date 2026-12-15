import { type FormEvent, useEffect, useState } from "react";

import {
  acceptInvite,
  ApiError,
  declineInvite,
  getInvite,
  type InviteRead,
  primeCsrf,
  signedInOwner,
  signIn,
  signOut,
} from "./api";
import { formatEditionDate } from "./headline";
import { firstWord, holdsLine } from "./roleChecks";
import { localDay, shortDate, shortDay, withFullStop } from "./storyDraft";
import { Button, Field, Headline } from "./ui";

const WRONG_DETAILS = "Email or password is wrong.";

type Loaded = { state: "loading" } | { state: "gone"; error: string } | { state: "ready"; invite: InviteRead; username: string | null };

/** The invite as the invited account sees it: the fields the read fills only for them. */
type Full = InviteRead & {
  facilitator_name: string;
  decision: string;
  success: string;
  commitment_date: string;
  edition_date: string;
  n: number;
  estimate_minutes: number;
  room: string[];
  holds: NonNullable<InviteRead["holds"]>;
};

const isFull = (invite: InviteRead): invite is Full => invite.pre_mortem_id !== null;

async function load(token: string): Promise<Loaded> {
  try {
    const [invite, me] = await Promise.all([getInvite(token), signedInOwner()]);
    return { state: "ready", invite, username: me.username };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { state: "gone", error: e.message };
    throw e;
  }
}

/** Who is in the room, by first name: the owner and the tagged pair first, then everyone else. */
function RoomLine({ invite }: { invite: Full }) {
  const tagged = [invite.skeptic, invite.outsider];
  const others = invite.room.filter((name) => !tagged.includes(name)).map(firstWord);
  return (
    <p className="invite-room">
      <span className="invite-tag invite-tag-owner">{invite.owner_first_name} · owner</span>
      {invite.skeptic && <span className="invite-tag">{firstWord(invite.skeptic)} · skeptic</span>}
      {invite.outsider && <span className="invite-tag">{firstWord(invite.outsider)} · outsider</span>}
      {others.length > 0 && <span className="invite-tag">{others.join(" · ")}</span>}
    </p>
  );
}

function holdsSentence(invite: Full): string {
  const holds = invite.holds.length ? `Acknowledged holds: ${holdsLine(invite.holds, invite.n)}.` : "No acknowledged holds.";
  return invite.pledged ? `${holds} ${invite.owner_first_name} has agreed to go last and not rebut.` : holds;
}

/** The story the facilitator is asked to run, as the Advance Edition prints it. */
function Brief({ invite }: { invite: Full }) {
  return (
    <figure aria-labelledby="invite-brief" className="story-front invite-brief">
      <p id="invite-brief" className="story-front-head">
        <span>The Advance Edition · the story</span>
        <span>{formatEditionDate(invite.edition_date)}</span>
      </p>
      <Headline name={invite.name} size="sm" as="p" />
      <p className="story-front-stmt">{withFullStop(invite.decision)}</p>
      <p>
        <span className="story-label">Success:</span> {invite.success}
      </p>
      <dl className="invite-facts">
        <div>
          <dt>Commitment</dt>
          <dd>{shortDate(invite.commitment_date)}</dd>
        </div>
        <div>
          <dt>Edition date</dt>
          <dd>{shortDate(invite.edition_date)}</dd>
        </div>
        <div>
          <dt>The room</dt>
          <dd>
            {invite.n} people · ~{invite.estimate_minutes} min
          </dd>
        </div>
      </dl>
      <RoomLine invite={invite} />
      <p className="story-small">{holdsSentence(invite)}</p>
    </figure>
  );
}

function YourJob({ owner }: { owner: string }) {
  const does = [
    `Pick the date with ${owner}`,
    "Keep time through each phase",
    "Hold the rules when it gets uncomfortable",
    "Put the pieces together",
    "Make sure each top risk gets an owner",
  ];
  const doesnt = ["Write reasons or take a turn", "Vote or rate confidence", "See anyone’s private answers", "Count in any result"];
  return (
    <section aria-labelledby="invite-job" className="invite-job">
      <h2 id="invite-job" className="home-box-title">
        Your job
      </h2>
      <div className="invite-job-cols">
        <div>
          <p className="story-label">You do</p>
          <ul className="invite-list">
            {does.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
        <div>
          <p className="story-label">You don't</p>
          <ul className="invite-list">
            {doesnt.map((d) => (
              <li key={d}>{d}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

interface Actions {
  invite: InviteRead;
  username: string | null;
  busy: boolean;
  onSignInAndAccept: (signIn: string, password: string) => Promise<boolean>;
  onAccept: () => void;
  onDecline: () => void;
  onSignOut: () => void;
}

function SignInForm({ invite, busy, onSignInAndAccept }: Pick<Actions, "invite" | "busy" | "onSignInAndAccept">) {
  const [signInAs, setSignInAs] = useState(invite.sign_in);
  const [password, setPassword] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!(await onSignInAndAccept(signInAs, password))) setPassword("");
  }

  return (
    <form className="invite-form" onSubmit={onSubmit}>
      <Field
        label="Sign-in"
        type="text"
        autoComplete="username"
        value={signInAs}
        onChange={(e) => setSignInAs(e.target.value)}
        hint={`Set by ${invite.owner_first_name}'s invite. We never send email.`}
      />
      <Field label="Password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
      <Button variant="primary" arrow type="submit" disabled={busy}>
        Sign in and accept
      </Button>
      <p className="story-small">No account yet? Ask whoever runs Pre-Mortem to add one for this sign-in.</p>
    </form>
  );
}

/** What the invite asks of whoever holds the link: sign in and accept, or decline. */
function Answer(props: Actions) {
  const { invite, username, busy } = props;
  const owner = invite.owner_first_name;
  if (invite.state === "accepted") {
    return (
      <>
        <p className="invite-done">✓ Accepted. {owner} can see it on their home.</p>
        {invite.pre_mortem_id !== null && (
          <Button variant="primary" arrow href={`/facilitating/${invite.pre_mortem_id}/practice/`}>
            Start the practice run
          </Button>
        )}
      </>
    );
  }
  if (invite.state === "declined") {
    return <p className="invite-done">Declined. {owner} sees it on their home.</p>;
  }
  let form;
  if (username === null) {
    form = <SignInForm invite={invite} busy={busy} onSignInAndAccept={props.onSignInAndAccept} />;
  } else if (isFull(invite)) {
    form = (
      <Button variant="primary" arrow onClick={props.onAccept} disabled={busy}>
        Accept
      </Button>
    );
  } else {
    form = (
      <p className="invite-other">
        This invite is for {invite.sign_in}.{" "}
        <Button variant="link" onClick={props.onSignOut} disabled={busy}>
          Sign out
        </Button>
      </p>
    );
  }
  return (
    <>
      {form}
      <p className="story-small">
        Can't do it?{" "}
        <Button variant="link" onClick={props.onDecline} disabled={busy}>
          Decline
        </Button>
        ; {owner} sees it on their home.
      </p>
    </>
  );
}

/** The facilitator's invite, opened from the link the owner copied. */
export function Invite({ token }: { token: string }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    load(token).then(
      (result) => live && setLoaded(result),
      (e: Error) => live && setError(e.message),
    );
    return () => {
      live = false;
    };
  }, [token]);

  /** Runs a write; a 404 means the invite is gone, anything else shows its message. */
  async function run(write: () => Promise<void>): Promise<boolean> {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      await write();
      return true;
    } catch (e) {
      if (e instanceof ApiError && e.status === 404) setLoaded({ state: "gone", error: e.message });
      else setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  const answered = (invite: InviteRead, username: string | null) => setLoaded({ state: "ready", invite, username });
  const username = loaded.state === "ready" ? loaded.username : null;

  async function onSignInAndAccept(typed: string, password: string): Promise<boolean> {
    setError(null);
    setBusy(true);
    let who: string | null;
    try {
      await primeCsrf();
      who = await signIn(typed, password);
    } catch (e) {
      const wrong = e instanceof ApiError && (e.status === 400 || e.status === 401);
      setError(wrong ? WRONG_DETAILS : (e as Error).message);
      setBusy(false);
      return false;
    }
    setBusy(false);
    return run(async () => {
      try {
        answered(await acceptInvite(token), who);
      } catch (e) {
        // Signed in as an account the invite isn't for: show the page as that account sees it.
        if (e instanceof ApiError && e.status === 403) answered(await getInvite(token), who);
        throw e;
      }
    });
  }

  const actions = {
    busy,
    username,
    onSignInAndAccept,
    onAccept: () => void run(async () => answered(await acceptInvite(token), username)),
    onDecline: () => void run(async () => answered(await declineInvite(token), username)),
    onSignOut: () =>
      void run(async () => {
        await signOut();
        answered(await getInvite(token), null);
      }),
  };

  const invite = loaded.state === "ready" ? loaded.invite : null;
  const full = invite && isFull(invite) ? invite : null;
  return (
    <div className="site">
      <header className="site-bar">
        <span>
          Pre-Mortem <span className="site-dim">· Facilitator invite</span>
        </span>
        {invite && (
          <span className="site-dim">
            For {full ? firstWord(full.facilitator_name) : invite.sign_in} · expires {shortDay(localDay(invite.expires_at))}
          </span>
        )}
      </header>
      <main className="story invite">
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        {loaded.state === "gone" && (
          <p role="alert" className="error">
            {loaded.error}
          </p>
        )}
        {invite && (
          <>
            <div className="invite-main">
              <div className="story-intro">
                <p className="story-label">{invite.name}</p>
                <h1 className="story-title">
                  {invite.owner_first_name} asked you to <em>facilitate a pre-mortem.</em>
                </h1>
              </div>
              {full && <Brief invite={full} />}
              <YourJob owner={invite.owner_first_name} />
            </div>
            <section aria-labelledby="invite-accept" className="home-box invite-accept">
              <h2 id="invite-accept" className="home-box-title">
                Sign in to accept
              </h2>
              <p className="story-small">You'll only see pre-mortems you're invited to.</p>
              <Answer invite={invite} {...actions} />
            </section>
          </>
        )}
      </main>
    </div>
  );
}
