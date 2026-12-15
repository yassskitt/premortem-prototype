import type { PreMortem, Roles, Room } from "./api";
import { firstWord, inviteText } from "./roleChecks";
import { localDay, shortDay, subtractDays } from "./storyDraft";
import { Button, CheckRow, Chip, CopyBlock, Kicker, PersonRow } from "./ui";

const PRESS_DAY_LEAD_DAYS = 14;

const roomPage = (id: number) => `/pre-mortems/${id}/room/`;
const rolesPage = (id: number) => `/pre-mortems/${id}/roles/`;
const schedulePage = (id: number) => `/pre-mortems/${id}/schedule/`;

/** The facilitator's invite and the room, as the owner's home shows them while they wait. */
export interface Waiting {
  roles: Roles;
  room: Room;
}

type Invite = NonNullable<PreMortem["progress"]["invite"]>;

/** F1, open while the facilitator hasn't accepted: why, and a way to choose someone else. */
function F1({ invite, first, id }: { invite: Invite; first: string; id: number }) {
  const title = {
    invited: "Facilitator hasn't accepted yet",
    declined: `${first} declined`,
    expired: "The invite expired",
    accepted: "",
  }[invite.state];
  return (
    <CheckRow
      level="needed"
      title={title}
      checkId="F1"
      action={
        <Button variant="link" href={rolesPage(id)}>
          Choose someone else
        </Button>
      }
    />
  );
}

function Schedule({ first, accepted, confirmed, id }: { first: string; accepted: boolean; confirmed: boolean; id: number }) {
  if (confirmed) {
    return (
      <div className="home-next-action">
        <Button variant="primary" arrow href={schedulePage(id)}>
          Schedule press day
        </Button>
      </div>
    );
  }
  return (
    <div className="home-next-action">
      <Button variant="primary" arrow disabled>
        Schedule press day
      </Button>
      <span className="story-small">{accepted ? `Opens when ${first} confirms the story.` : `Opens when ${first} accepts.`}</span>
    </div>
  );
}

/** The Next block from the roles' save until the facilitator confirms: waiting on them to accept,
 * or to confirm the story once they have, or F1 when they declined or the invite ran out. */
export function FacilitatorNext({ preMortem, waiting }: { preMortem: PreMortem; waiting: Waiting }) {
  const invite = preMortem.progress.invite as Invite;
  const facilitator = waiting.roles.facilitator;
  const first = firstWord(facilitator?.name ?? "");
  const before = shortDay(subtractDays(preMortem.commitment_date, PRESS_DAY_LEAD_DAYS));
  const link = facilitator ? `${window.location.origin}${facilitator.invite_url}` : "";
  const open = invite.state === "invited";
  const confirmed = invite.state === "accepted" && preMortem.progress.schedule?.confirmed_at != null;
  return (
    <section aria-label="Next" className="home-next">
      <div className="home-next-text">
        <Kicker tone="accent">
          {confirmed ? "Next · Schedule" : open || invite.state === "accepted" ? "Step 6 · waiting" : "Step 6 · facilitator"}
        </Kicker>
        {open && (
          <>
            <span className="home-next-title">Waiting for {first} to accept.</span>
            <span className="home-next-sub">
              Invite created {shortDay(localDay(invite.created_at))} · expires {shortDay(localDay(invite.expires_at))}. Scheduling opens
              once {first} accepts and confirms the story.
            </span>
          </>
        )}
        {invite.state === "accepted" && (
          <span className="home-next-title">{confirmed ? `${first} confirmed. Pick press day together.` : `Waiting for ${first} to confirm the story.`}</span>
        )}
        {invite.state !== "accepted" && <F1 invite={invite} first={first} id={preMortem.id} />}
        {open && (
          <CopyBlock label="Invite to copy" text={inviteText(facilitator?.name ?? "", preMortem.name, before, link)} copyLabel="Copy invite again" />
        )}
      </div>
      <Schedule first={first} accepted={invite.state === "accepted"} confirmed={confirmed} id={preMortem.id} />
    </section>
  );
}

/** Who is in the room, with the facilitator last: pending until they accept. */
export function TheRoom({ preMortem, waiting }: { preMortem: PreMortem; waiting: Waiting }) {
  const n = preMortem.progress.room?.n ?? 0;
  const facilitator = waiting.roles.facilitator;
  const accepted = preMortem.progress.invite?.state === "accepted";
  return (
    <section aria-labelledby="home-room" className="home-box">
      <div className="home-story-head">
        <h2 id="home-room" className="home-box-title">
          The room · {n} contributors + facilitator
        </h2>
        <Button variant="link" href={roomPage(preMortem.id)}>
          Edit the room
        </Button>
      </div>
      <ul className="home-room">
        {waiting.room.members.map((m) => (
          <li key={m.id}>
            <PersonRow name={m.name} role={m.team || undefined} />
          </li>
        ))}
        {facilitator && (
          <li>
            <PersonRow name={facilitator.name} tag={<Chip>{accepted ? "Facilitator" : "Facilitator · pending"}</Chip>} />
          </li>
        )}
      </ul>
    </section>
  );
}
