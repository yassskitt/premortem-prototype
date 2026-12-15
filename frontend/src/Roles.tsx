import { type ReactNode, useEffect, useState } from "react";

import {
  ApiError,
  getPreMortem,
  getRoles,
  getRoom,
  type Owner,
  type PreMortem,
  primeCsrf,
  type Roles as SavedRoles,
  type Room,
  saveRoles,
  signedInOwner,
} from "./api";
import { goTo } from "./navigate";
import { ReadOnly, storyLocked } from "./storyLock";
import { OwnerBar, ownerName } from "./OwnerBar";
import {
  canAcknowledge,
  contributor,
  FACILITATOR_MAX,
  firstWord,
  gate,
  inviteText,
  isOwner,
  type RoleCheck,
  roleChecks,
  type Tag,
} from "./roleChecks";
import { REASON_MAX, shortDay, subtractDays } from "./storyDraft";
import { Button, CheckRow, Chip, CopyBlock, Field, Kicker, ownerSteps, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";
const HOME = "/home/";
const PRESS_DAY_LEAD_DAYS = 14;
const SIGN_IN_HINT = "The email or username they sign in with. Nothing is sent; you copy the invite yourself.";

type Member = Room["members"][number];
type OwnerKeys = { name: string; signIn: string };

type Loaded =
  | { state: "loading" }
  | { state: "not found"; owner: Owner }
  | { state: "ready"; owner: Owner; preMortem: PreMortem; room: Member[]; roles: SavedRoles };

const key = (text: string) => text.trim().toLowerCase();

/** The saved invite's link, while the facilitator typed is still the one it was made for. */
function savedLink(saved: SavedRoles, name: string, signIn: string): string | null {
  const f = saved.facilitator;
  if (f === null || f.state === "declined" || f.state === "expired") return null;
  if (key(f.name) !== key(name) || key(f.sign_in) !== key(signIn)) return null;
  return `${window.location.origin}${f.invite_url}`;
}

function OwnerNeeded() {
  return (
    <div className="roles-needed">
      <p className="roles-needed-title">
        <Chip level="needed" /> <span>You can't facilitate your own plan.</span> <span className="ae-check-id">R1</span>
      </p>
      <p className="roles-needed-text">
        The facilitator decides who speaks and when to move on. If that's the owner, every pause reads as a signal.
      </p>
      <p className="story-label">Who could do it?</p>
      <ul className="roles-suggestions">
        <li>A peer from another team</li>
        <li>Someone in ops, product or a PMO, unaffected by the outcome</li>
        <li>An outside facilitator. They only need an account.</li>
      </ul>
    </div>
  );
}

function ContributorNeeded({
  member,
  tagged,
  onPickElse,
  onRemove,
}: {
  member: Member;
  tagged: boolean;
  onPickElse: () => void;
  onRemove: () => void;
}) {
  return (
    <div className="roles-needed">
      <p className="roles-needed-title">
        <Chip level="needed" /> <span>{member.name} is a contributor</span> <span className="ae-check-id">R2</span>
      </p>
      <p className="roles-needed-text">
        Facilitators don't write, vote or rate, so {firstWord(member.name)} would lose their voice.
      </p>
      <span className="roles-needed-actions">
        <Button variant="fix" onClick={onPickElse}>
          Pick someone else
        </Button>
        {!tagged && <Button onClick={onRemove}>Remove {member.name} as a contributor</Button>}
      </span>
    </div>
  );
}

const PICKS: Record<Tag, { title: string; ask: string }> = {
  skeptic: { title: "Skeptic", ask: "Who is most likely to disagree with this plan?" },
  outsider: { title: "Outsider", ask: "Who knows the area but isn’t on the team doing it?" },
};

function TagPick({
  tag,
  room,
  value,
  onChange,
}: {
  tag: Tag;
  room: Member[];
  value: number | null;
  onChange: (id: number | null) => void;
}) {
  const chosen = room.find((m) => m.id === value);
  return (
    <section aria-labelledby={`roles-${tag}`} className="roles-pick">
      <span className="roles-pick-head">
        <h2 id={`roles-${tag}`} className="roles-pick-title">
          {PICKS[tag].title}
        </h2>
        <span className="story-small">{PICKS[tag].ask}</span>
      </span>
      <span className="roles-pick-options">
        {room.map((m) => (
          <button
            key={m.id}
            type="button"
            className="roles-option"
            aria-pressed={m.id === value}
            onClick={() => onChange(m.id === value ? null : m.id)}
          >
            {m.name}
          </button>
        ))}
      </span>
      <span className="story-small">
        {chosen ? `${chosen.name} is tagged ${tag} for the facilitator.` : "Pick one, or acknowledge going without."}
      </span>
    </section>
  );
}

function HoldReason({ tag, onAcknowledge }: { tag: Tag; onAcknowledge: (reason: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <span className="roles-reason">
      <input
        type="text"
        aria-label={`Reason to go without a ${tag}`}
        placeholder="Why go without?"
        value={reason}
        maxLength={REASON_MAX}
        onChange={(e) => setReason(e.target.value)}
      />
      <Button variant="fix" disabled={!canAcknowledge(reason)} onClick={() => onAcknowledge(reason.trim())}>
        Acknowledge
      </Button>
    </span>
  );
}

function Checks({ checks, onAcknowledge }: { checks: RoleCheck[]; onAcknowledge: (tag: Tag, reason: string) => void }) {
  return (
    <>
      <div className="story-checks-head">
        <h2 className="story-checks-title">Before we go to print</h2>
        <span className="room-criterion">Criteria 4 + 5</span>
      </div>
      {checks.map((c) => (
        <CheckRow key={c.id} level={c.level} title={c.title} hint={c.hint} checkId={c.id}>
          {c.level === "hold" && c.tag && <HoldReason tag={c.tag} onAcknowledge={(r) => onAcknowledge(c.tag!, r)} />}
        </CheckRow>
      ))}
    </>
  );
}

function Invite({
  preMortem,
  name,
  link,
  onCopied,
}: {
  preMortem: PreMortem;
  name: string;
  link: string | null;
  onCopied: () => void;
}) {
  const before = shortDay(subtractDays(preMortem.commitment_date, PRESS_DAY_LEAD_DAYS));
  const text = inviteText(name, preMortem.name, before, link ?? "");
  return (
    <CopyBlock
      key={link ?? "none"}
      label="Invite to copy"
      text={text}
      copyLabel="Copy invite"
      disabled={link === null}
      onCopied={onCopied}
      note={`Works once, for ${firstWord(name)} only. Expires in 14 days.`}
    >
      {text.slice(0, text.length - (link ?? "").length)}
      {link ? <b>{link}</b> : <i>Save roles to make the link.</i>}
    </CopyBlock>
  );
}

/** What the page holds as the owner edits: the facilitator typed, the tags, and the holds kept. */
interface Draft {
  name: string;
  signIn: string;
  skeptic: number | null;
  outsider: number | null;
  acked: Record<Tag, string | null>;
  /** A contributor to take out of the room when the roles are saved. */
  remove: number | null;
}

function draftOf(roles: SavedRoles): Draft {
  return {
    name: roles.facilitator?.name ?? "",
    signIn: roles.facilitator?.sign_in ?? "",
    skeptic: roles.skeptic_id,
    outsider: roles.outsider_id,
    acked: { skeptic: roles.skeptic_reason || null, outsider: roles.outsider_reason || null },
    remove: null,
  };
}

function toSave(draft: Draft) {
  return {
    facilitator: { name: draft.name.trim(), sign_in: draft.signIn.trim() },
    skeptic_id: draft.skeptic,
    outsider_id: draft.outsider,
    skeptic_reason: draft.skeptic === null ? (draft.acked.skeptic ?? "") : "",
    outsider_reason: draft.outsider === null ? (draft.acked.outsider ?? "") : "",
    remove_member_id: draft.remove,
  };
}

function gateLine(closed: string | null, link: string | null, copied: boolean, name: string): string | null {
  if (closed !== null) return closed;
  if (link === null) return null;
  return copied ? `Invite copied. Send it however you usually reach ${firstWord(name)}.` : "Don’t forget to copy the invite.";
}

function Facilitator({
  draft,
  owner,
  room,
  set,
  children,
}: {
  draft: Draft;
  owner: OwnerKeys;
  room: Member[];
  set: (change: Partial<Draft>) => void;
  children: ReactNode;
}) {
  const named = key(draft.name) !== "" && key(draft.signIn) !== "";
  const own = named && isOwner(draft.name, draft.signIn, owner);
  const member = contributor(draft.name, room);
  return (
    <section aria-labelledby="roles-fac" className="roles-fac">
      <span className="roles-fac-head">
        <h2 id="roles-fac" className="roles-pick-title">
          Facilitator
        </h2>
        <span className="story-small">Keeps time and holds the rules. Not you, not a contributor.</span>
      </span>
      <div className="roles-fac-fields">
        <Field
          label="Name"
          value={draft.name}
          maxLength={FACILITATOR_MAX}
          invalid={own || member !== undefined}
          onChange={(e) => set({ name: e.target.value })}
        />
        <Field
          label="Their sign-in"
          value={draft.signIn}
          maxLength={FACILITATOR_MAX}
          autoComplete="off"
          invalid={own}
          onChange={(e) => set({ signIn: e.target.value })}
        />
      </div>
      <span className="story-small">{SIGN_IN_HINT}</span>
      {own && <OwnerNeeded />}
      {member && (
        <ContributorNeeded
          member={member}
          tagged={member.id === draft.skeptic || member.id === draft.outsider}
          onPickElse={() => set({ name: "", signIn: "" })}
          onRemove={() => set({ remove: member.id })}
        />
      )}
      {named && !own && !member && children}
    </section>
  );
}

function RolesPage({ id, loaded }: { id: number; loaded: Extract<Loaded, { state: "ready" }> }) {
  const [draft, setDraft] = useState(() => draftOf(loaded.roles));
  const [room, setRoom] = useState(loaded.room);
  const [saved, setSaved] = useState(loaded.roles);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const owner = { name: ownerName(loaded.owner), signIn: loaded.owner.username ?? "" };
  const staying = room.filter((m) => m.id !== draft.remove);
  const nameOf = (memberId: number | null) => staying.find((m) => m.id === memberId)?.name ?? null;
  const checks = roleChecks(
    { name: draft.name, signIn: draft.signIn, skeptic: nameOf(draft.skeptic), outsider: nameOf(draft.outsider), acked: draft.acked },
    owner,
    staying,
  );
  const closed = gate(checks);
  const link = savedLink(saved, draft.name, draft.signIn);
  const set = (change: Partial<Draft>) => setDraft((d) => ({ ...d, ...change }));

  async function onSave() {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      const next = await saveRoles(id, toSave(draft));
      if (savedLink(next, draft.name, draft.signIn) !== link) setCopied(false);
      setRoom(staying);
      set({ remove: null });
      setSaved(next);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  }

  return (
    <main className="story">
      <div className="story-form">
        <div className="story-intro">
          <Kicker tone="accent">Assign roles</Kicker>
          <h1 className="story-title">
            Three people <em>make the room work.</em>
          </h1>
          <p className="story-standfirst">
            Someone neutral to run it, someone likely to disagree, and someone who sees it from outside your team.
          </p>
        </div>
        <Facilitator draft={draft} owner={owner} room={staying} set={set}>
          <Invite preMortem={loaded.preMortem} name={draft.name} link={link} onCopied={() => setCopied(true)} />
        </Facilitator>
        <div className="roles-picks">
          {(["skeptic", "outsider"] as const).map((tag) => (
            <TagPick key={tag} tag={tag} room={staying} value={draft[tag]} onChange={(memberId) => set({ [tag]: memberId })} />
          ))}
        </div>
      </div>
      <aside aria-label="Before we go to print" className="story-checks">
        <Checks checks={checks} onAcknowledge={(tag, reason) => set({ acked: { ...draft.acked, [tag]: reason } })} />
        <div className="story-gate">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button variant="primary" arrow disabled={closed !== null || busy} onClick={onSave}>
            Save roles
          </Button>
          <p className="story-gate-text">{gateLine(closed, link, copied, draft.name)}</p>
          <span className="story-small">Skeptic and outsider tags are private to you and the facilitator.</span>
        </div>
      </aside>
    </main>
  );
}

async function load(id: number): Promise<Loaded> {
  const owner = await signedInOwner();
  try {
    const [preMortem, room, roles] = await Promise.all([getPreMortem(id), getRoom(id), getRoles(id)]);
    return { state: "ready", owner, preMortem, room: room.members, roles };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { state: "not found", owner };
    throw e;
  }
}

/** Step 5: the owner names a facilitator and copies their invite, and tags a skeptic and an outsider. */
export function Roles({ id }: { id: number }) {
  const [loaded, setLoaded] = useState<Loaded>({ state: "loading" });
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    load(id).then(
      (result) => {
        if (live) setLoaded(result);
      },
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && e.status === 401) goTo(SIGN_IN);
        else setError((e as Error).message);
      },
    );
    return () => {
      live = false;
    };
  }, [id]);

  return (
    <div className="site">
      {loaded.state !== "loading" && (
        <OwnerBar owner={loaded.owner} home={`/pre-mortems/${id}/`}>
          · The contributors · Step 5 of 11
        </OwnerBar>
      )}
      <StepTrack steps={ownerSteps(4)} label="Your journey" className="story-track" />
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {loaded.state === "not found" && (
        <main className="story">
          <div className="story-intro">
            <p role="alert">not found</p>
            <Button variant="link" href={HOME}>
              Go to your pre-mortems
            </Button>
          </div>
        </main>
      )}
      {loaded.state === "ready" && (
        <ReadOnly locked={storyLocked(loaded.preMortem)}>
          <RolesPage id={id} loaded={loaded} />
        </ReadOnly>
      )}
    </div>
  );
}
