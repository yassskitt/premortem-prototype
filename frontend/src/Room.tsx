import { type FormEvent, useEffect, useState } from "react";

import {
  ApiError,
  getPreMortem,
  getRoom,
  type Owner,
  primeCsrf,
  type Relationship,
  type RoomMember,
  saveRoom,
  signedInOwner,
} from "./api";
import { goTo } from "./navigate";
import { OwnerBar, ownerName } from "./OwnerBar";
import { NAME_MAX, REASON_MAX } from "./storyDraft";
import { ReadOnly, storyLocked } from "./storyLock";
import { canAcknowledge, estimate, GATE_OPEN, gate, isHold, people, type RoomCheck, roomChecks } from "./roomChecks";
import { Button, CheckRow, Chip, type Choice, Choices, Field, Kicker, ownerSteps, PersonRow, StepTrack } from "./ui";

const SIGN_IN = "/sign-in/";
const HOME = "/home/";
const TEAM_MAX = 60;

const RELATIONSHIPS: Choice<Relationship>[] = [
  { value: "reports", label: "Reports to me" },
  { value: "peer", label: "Peer" },
  { value: "other", label: "Other team" },
];

/** A listed person as the page holds them: `key` tells rows apart before the server gives an id. */
type Member = RoomMember & { key: string };

type Loaded =
  | { state: "loading" }
  | { state: "not found"; owner: Owner }
  | { state: "ready"; owner: Owner; members: Member[]; acked: string | null; locked: boolean };

let nextKey = 0;
const keyed = (member: RoomMember): Member => ({ ...member, key: `m${++nextKey}` });

function Person({
  member,
  onRelationship,
  onRemove,
}: {
  member: Member;
  onRelationship: (relationship: Relationship) => void;
  onRemove: () => void;
}) {
  return (
    <li className="room-person">
      <PersonRow name={member.name} role={member.team || undefined} className="room-person-who" />
      <Choices
        label={`Relationship to you: ${member.name}`}
        choices={RELATIONSHIPS}
        value={member.relationship}
        onChange={onRelationship}
        className="room-relationship"
      />
      <Button className="ae-btn-icon" aria-label={`Remove ${member.name}`} onClick={onRemove}>
        ×
      </Button>
    </li>
  );
}

function AddPerson({ onAdd }: { onAdd: (name: string, team: string) => void }) {
  const [name, setName] = useState("");
  const [team, setTeam] = useState("");

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!name.trim()) return;
    onAdd(name.trim(), team.trim());
    setName("");
    setTeam("");
  }

  return (
    <form className="room-add" onSubmit={onSubmit}>
      <Field label="Name" value={name} maxLength={NAME_MAX} onChange={(e) => setName(e.target.value)} />
      <Field label="Role or team" value={team} maxLength={TEAM_MAX} onChange={(e) => setTeam(e.target.value)} />
      <Button variant="solid" type="submit">
        + Add
      </Button>
    </form>
  );
}

/** C3's Hold: the room won't fit in an hour, so the owner keeps everyone with a reason. */
function HoldBox({ n, onAcknowledge }: { n: number; onAcknowledge: (reason: string) => void }) {
  const [keeping, setKeeping] = useState(false);
  const [reason, setReason] = useState("");
  return (
    <div className="story-hold">
      <p className="story-hold-title">
        <Chip level="hold" /> {n} people won't fit in an hour.
      </p>
      <p className="story-hold-text">
        Going on the record alone takes about 25 minutes, and quieter people get less time. Estimated session:{" "}
        {estimate(n)} minutes.
      </p>
      <div className="story-hold-choices">
        <button type="button" className="story-option" aria-pressed={keeping} onClick={() => setKeeping(true)}>
          <span className="story-option-label">Keep {n}, book 90 minutes</span>
          <span className="story-option-sub">Give a reason. Scheduling will require 90.</span>
        </button>
      </div>
      {keeping && (
        <>
          <Field
            label="Why keep everyone?"
            value={reason}
            maxLength={REASON_MAX}
            onChange={(e) => setReason(e.target.value)}
          />
          <Button variant="fix" disabled={!canAcknowledge(reason)} onClick={() => onAcknowledge(reason.trim())}>
            Acknowledge
          </Button>
        </>
      )}
    </div>
  );
}

function Checks({ checks, n }: { checks: RoomCheck[]; n: number }) {
  return (
    <>
      <div className="story-checks-head">
        <h2 className="story-checks-title">Before we go to print</h2>
        <span className="room-criterion">Criterion 4</span>
      </div>
      {checks.map((c) => (
        <CheckRow key={c.id} level={c.level} title={c.title} hint={c.hint} checkId={c.id} />
      ))}
      <div className="room-estimate">
        <span className="room-estimate-text">
          <span className="story-label">Estimated session</span>
          <span className="story-small">Each contributor adds a turn on the record</span>
        </span>
        <span className={estimate(n) > 60 ? "room-estimate-minutes room-estimate-long" : "room-estimate-minutes"}>
          {estimate(n)}
          <span className="room-estimate-unit"> min</span>
        </span>
      </div>
    </>
  );
}

function RoomPage({ id, loaded }: { id: number; loaded: Extract<Loaded, { state: "ready" }> }) {
  const [members, setMembers] = useState(loaded.members);
  const [acked, setAcked] = useState(loaded.acked);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const n = people(members.length);
  const reason = isHold(n) ? acked : null;
  const checks = roomChecks(
    members.map((m) => m.relationship),
    reason,
  );
  const closed = gate(checks);

  function change(next: Member[]) {
    // Below a Hold the reason no longer applies, so it goes.
    if (!isHold(people(next.length))) setAcked(null);
    setMembers(next);
  }

  async function onContinue() {
    setError(null);
    setBusy(true);
    try {
      await primeCsrf();
      const sent = members.map(({ id: memberId, name, team, relationship }) => ({
        id: memberId,
        name,
        team,
        relationship,
      }));
      await saveRoom(id, { members: sent, hold_reason: reason ?? "" });
      goTo(`/pre-mortems/${id}/roles/`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="story">
      <div className="story-form">
        <div className="story-intro">
          <Kicker tone="accent">Test the room · CTA 2</Kicker>
          <h1 className="story-title">
            Who holds <em>a piece of this?</em>
          </h1>
          <p className="story-standfirst">
            People who know the plan well enough to see how it fails. 4–6 works best. They join with a code on the
            day; no accounts.
          </p>
        </div>
        <section aria-labelledby="room-list" className="room-list">
          <div className="room-list-head">
            <h2 id="room-list" className="room-list-title">
              Contributors · {n}
            </h2>
            <span className="story-small">Relationship only feeds the checks. Nobody else sees it.</span>
          </div>
          <PersonRow
            name={ownerName(loaded.owner)}
            you
            tag={<Chip level="owner">Owner · goes last</Chip>}
            className="room-owner"
          />
          <ul className="room-people">
            {members.map((m) => (
              <Person
                key={m.key}
                member={m}
                onRelationship={(relationship) =>
                  change(members.map((x) => (x.key === m.key ? { ...x, relationship } : x)))
                }
                onRemove={() => change(members.filter((x) => x.key !== m.key))}
              />
            ))}
          </ul>
          <AddPerson
            onAdd={(name, team) => change([...members, keyed({ id: null, name, team, relationship: "other" })])}
          />
        </section>
      </div>
      <aside aria-label="Before we go to print" className="story-checks">
        <Checks checks={checks} n={n} />
        {isHold(n) && reason === null && <HoldBox n={n} onAcknowledge={setAcked} />}
        <div className="story-gate">
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <Button variant="primary" arrow disabled={closed !== null || busy} onClick={onContinue}>
            Continue to roles
          </Button>
          <p className="story-gate-text">{closed ?? GATE_OPEN}</p>
        </div>
      </aside>
    </main>
  );
}

async function load(id: number): Promise<Loaded> {
  const owner = await signedInOwner();
  try {
    const [preMortem, room] = await Promise.all([getPreMortem(id), getRoom(id)]);
    return {
      state: "ready",
      owner,
      members: room.members.map(keyed),
      acked: room.hold_reason || null,
      locked: storyLocked(preMortem),
    };
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return { state: "not found", owner };
    throw e;
  }
}

/** Step 4: the owner lists who will be in the room, and the checks weigh its size and mix. */
export function Room({ id }: { id: number }) {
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
      {loaded.state !== "loading" && <OwnerBar owner={loaded.owner}>· The contributors · Step 4 of 11</OwnerBar>}
      <StepTrack steps={ownerSteps(3)} label="Your journey" className="story-track" />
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
        <ReadOnly locked={loaded.locked}>
          <RoomPage id={id} loaded={loaded} />
        </ReadOnly>
      )}
    </div>
  );
}
