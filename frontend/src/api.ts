import { demoPanel } from "./demoPanel";
import type { Status } from "./storyDraft";

/** An error response from the API: the server's message, and the status it came with. */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** The join was refused because the email has a place; a rejoin code would take it. */
    readonly needsRejoinCode = false,
  ) {
    super(message);
  }
}

function csrfToken(): string {
  const match = document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
  return match?.[1] ? decodeURIComponent(match[1]) : "";
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    // A demo panel's frame names its panel, so the API serves it that actor's session.
    headers: { "Content-Type": "application/json", "X-CSRFToken": csrfToken(), ...demoPanel(), ...init?.headers },
  });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string; needs_rejoin_code?: boolean };
    throw new ApiError(
      body.error ?? `Request failed (${response.status})`,
      response.status,
      body.needs_rejoin_code === true,
    );
  }
  return (await response.json()) as T;
}

function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  return request<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });
}

export function post<T>(path: string, body?: unknown): Promise<T> {
  return send<T>("POST", path, body);
}

export function put<T>(path: string, body: unknown): Promise<T> {
  return send<T>("PUT", path, body);
}

/** Ask Django to set the CSRF cookie; call once before the first write. */
export function primeCsrf(): Promise<unknown> {
  return request("/api/csrf/");
}

interface SignedIn {
  username: string | null;
}

/** Who is signed in on this browser, with the name they gave; both null when nobody is. */
export interface Owner extends SignedIn {
  name: string | null;
  /** Staff, or has created a press day: home links such an account to the console. */
  facilitator: boolean;
}

export function signedInOwner(): Promise<Owner> {
  return request<Owner>("/api/auth/me/");
}

/** The facilitator signed in on this browser, or null. */
export async function whoIsSignedIn(): Promise<string | null> {
  return (await signedInOwner()).username;
}

export async function signIn(username: string, password: string): Promise<string | null> {
  return (await post<SignedIn>("/api/auth/sign-in/", { username, password })).username;
}

export async function signOut(): Promise<void> {
  await post<SignedIn>("/api/auth/sign-out/");
}

/** A story as the owner saves it: the draft's fields under the API's names. */
export interface StoryFields {
  name: string;
  decision: string;
  success: string;
  commitment_date: string;
  edition_date: string;
  status: Status;
  committed_reason: string;
}

/** The room as last saved: how many people, counting the owner, and the reason a Hold was kept. */
export interface RoomProgress {
  n: number;
  saved_at: string;
  hold_reason: string;
}

/** The roles as last saved: who facilitates, who is tagged, and which of R1 and R2 fail now. */
export interface RolesProgress {
  facilitator: string;
  skeptic: string | null;
  outsider: string | null;
  skeptic_reason: string;
  outsider_reason: string;
  needed: ("R1" | "R2")[];
}

export type InviteState = "invited" | "accepted" | "declined" | "expired";

/** The facilitator's invite: made when the roles are first saved. */
export interface InviteProgress {
  state: InviteState;
  created_at: string;
  accepted_at: string | null;
  expires_at: string;
}

export type Practice = "" | "done" | "skipped";
export type ScheduleCheck = "S1" | "S2" | "S3";

/** Press day as locked: each value null until it is. */
export interface PressDayTime {
  date: string | null;
  start: string | null;
  minutes: number | null;
  gap_reason: string;
  length_reason: string;
}

/** The facilitator's practice and confirming, and press day once locked; `open` lists S1-S3 that
 * fail now without a reason given. */
export interface ScheduleProgress extends PressDayTime {
  confirmed_at: string | null;
  practice: Practice;
  open: ScheduleCheck[];
}

/** Where the contributor steps stand: each null until that step is saved. */
export interface Progress {
  room: RoomProgress | null;
  roles: RolesProgress | null;
  invite: InviteProgress | null;
  schedule: ScheduleProgress | null;
}

export interface PreMortem extends StoryFields {
  id: number;
  pledged_at: string | null;
  created_at: string;
  progress: Progress;
  /** The press day opened from this pre-mortem, null until it is: only whether it has printed,
   * and after that where the follow-ups and check-ins stand. */
  press_day:
    | { printed: false; follow_ups: null; check_ins: null }
    | { printed: true; follow_ups: FollowUps; check_ins: CheckInsProgress }
    | null;
}

/** The owner's call at go/no-go for the commitment date. */
export type GoNoGoCall = "go" | "modify" | "pause";

/** Where the check-ins after press day stand: each one's date and when it was saved. */
export interface CheckInsProgress {
  follow_up_edition: string;
  follow_up_saved_at: string | null;
  go_no_go: string;
  gonogo_saved_at: string | null;
  gonogo_call: GoNoGoCall | null;
  /** Go/no-go's day has ended unsaved. */
  gonogo_late: boolean;
  edition_day: string;
  /** When the owner finished edition day, closing the story. */
  closed_at: string | null;
}

/** The follow-ups after press day: when the owner marked them sent, whether they are overdue
 * (K1), and the follow-up edition that comes next. */
export interface FollowUps {
  sent_at: string | null;
  late: boolean;
  follow_up_edition: string;
}

/** A story as a draft sends it: a draft with no status is sent as it is, and refused. */
export type StoryToSave = Omit<StoryFields, "status"> & { status: Status | null };

export interface NewOwner {
  username: string;
  name: string;
  pre_mortem: PreMortem;
}

/** Create the owner's account with their story saved to it; the browser is then signed in. */
export function createOwner(owner: {
  name: string;
  email: string;
  password: string;
  story: StoryToSave;
}): Promise<NewOwner> {
  return post<NewOwner>("/api/owners/", owner);
}

/** One of the signed-in owner's pre-mortems. */
export async function getPreMortem(id: number): Promise<PreMortem> {
  return (await request<{ pre_mortem: PreMortem }>(`/api/pre-mortems/${id}/`)).pre_mortem;
}

/** The signed-in account's pre-mortems, newest first. */
export async function listPreMortems(): Promise<PreMortem[]> {
  return (await request<{ pre_mortems: PreMortem[] }>("/api/pre-mortems/")).pre_mortems;
}

/** Save another story to the signed-in account. */
export async function createPreMortem(story: StoryToSave): Promise<PreMortem> {
  return (await post<{ pre_mortem: PreMortem }>("/api/pre-mortems/", { story })).pre_mortem;
}

/** Replace the story of one of the signed-in owner's pre-mortems. */
export async function updatePreMortem(id: number, story: StoryToSave): Promise<PreMortem> {
  return (await send<{ pre_mortem: PreMortem }>("PUT", `/api/pre-mortems/${id}/`, { story })).pre_mortem;
}

/** Record that the owner agreed to go last and not to rebut. */
export async function pledge(id: number): Promise<PreMortem> {
  const body = { go_last: true, no_rebuttal: true };
  return (await post<{ pre_mortem: PreMortem }>(`/api/pre-mortems/${id}/pledge/`, body)).pre_mortem;
}

export type Relationship = "reports" | "peer" | "other";

/** Someone the owner lists for the room; `id` is null until the room is saved with them in it. */
export interface RoomMember {
  id: number | null;
  name: string;
  team: string;
  relationship: Relationship;
}

export interface Room {
  members: (RoomMember & { id: number })[];
  hold_reason: string;
  saved_at: string | null;
}

/** The people listed for one of the signed-in owner's pre-mortems. */
export function getRoom(id: number): Promise<Room> {
  return request<Room>(`/api/pre-mortems/${id}/room/`);
}

/** Save the room's list in place of the last one; members sent with an id keep it. */
export function saveRoom(id: number, room: { members: RoomMember[]; hold_reason: string }): Promise<Room> {
  return send<Room>("PUT", `/api/pre-mortems/${id}/room/`, room);
}

/** The facilitator as named, with their invite; `invite_url` is a path on this site. */
export interface Facilitator {
  name: string;
  sign_in: string;
  state: InviteState;
  invite_url: string;
  created_at: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface Roles {
  facilitator: Facilitator | null;
  skeptic_id: number | null;
  outsider_id: number | null;
  skeptic_reason: string;
  outsider_reason: string;
}

export interface RolesToSave {
  facilitator: { name: string; sign_in: string };
  skeptic_id: number | null;
  outsider_id: number | null;
  skeptic_reason: string;
  outsider_reason: string;
  remove_member_id: number | null;
}

/** Who facilitates one of the signed-in owner's pre-mortems, and who is tagged in its room. */
export function getRoles(id: number): Promise<Roles> {
  return request<Roles>(`/api/pre-mortems/${id}/roles/`);
}

/** Save the roles; the invite is kept for the same facilitator and replaced for anyone else. */
export function saveRoles(id: number, roles: RolesToSave): Promise<Roles> {
  return send<Roles>("PUT", `/api/pre-mortems/${id}/roles/`, roles);
}

/** A hold the owner kept, by its check's id, with their reason. */
export interface KeptHold {
  id: "D6" | "C3" | "R3" | "R4" | "S2" | "S3";
  reason: string;
}

/** The schedule page's read: the accepted facilitator's progress, press day once locked, and the
 * room's size with the minutes it needs. */
export interface Schedule extends PressDayTime {
  facilitator: { name: string; confirmed_at: string | null; practice: Practice } | null;
  n: number;
  budget_minutes: number;
}

export interface ScheduleToSave {
  date: string;
  start: string;
  minutes: number;
  gap_reason: string;
  length_reason: string;
}

export function getSchedule(id: number): Promise<Schedule> {
  return request<Schedule>(`/api/pre-mortems/${id}/schedule/`);
}

/** Lock press day, or move it once locked. */
export function saveSchedule(id: number, schedule: ScheduleToSave): Promise<Schedule> {
  return send<Schedule>("PUT", `/api/pre-mortems/${id}/schedule/`, schedule);
}

/** What an invite's link shows. The fields from `pre_mortem_id` on are null unless the invited
 * account is the one signed in. */
export interface InviteRead {
  name: string;
  owner_first_name: string;
  sign_in: string;
  state: InviteState;
  expires_at: string;
  pre_mortem_id: number | null;
  facilitator_name: string | null;
  decision: string | null;
  success: string | null;
  commitment_date: string | null;
  edition_date: string | null;
  n: number | null;
  estimate_minutes: number | null;
  room: string[] | null;
  skeptic: string | null;
  outsider: string | null;
  pledged: boolean | null;
  holds: KeptHold[] | null;
}

const inviteUrl = (token: string) => `/api/invites/${encodeURIComponent(token)}/`;

export function getInvite(token: string): Promise<InviteRead> {
  return request<InviteRead>(inviteUrl(token));
}

/** Accept as the signed-in account, which must be the one the invite names. */
export function acceptInvite(token: string): Promise<InviteRead> {
  return post<InviteRead>(`${inviteUrl(token)}accept/`);
}

/** Decline; anyone holding the link may, until the invite is answered. */
export function declineInvite(token: string): Promise<InviteRead> {
  return post<InviteRead>(`${inviteUrl(token)}decline/`);
}

export interface Phase {
  code: string;
  name: string;
}

export interface PressDaySummary {
  id: number;
  decision_name: string;
  edition_date: string;
  phase: Phase;
  /** When the corrected edition printed, as an ISO time; null until then. */
  printed_at: string | null;
}

export interface ConsoleContributor {
  id: number;
  name: string;
  /** What they joined with; only the console ever carries it. */
  email: string;
  joined_late: boolean;
  /** Only ever true once printed: before that the list holds active contributors only. */
  removed: boolean;
  /** Null once printed, as are the other keys that came from the contributor's seat. */
  late_acknowledged: boolean | null;
  /** Too many wrong rejoin codes: nobody can take the place until the facilitator issues a new one. */
  locked: boolean | null;
  /** Marked by the facilitator as the decision's owner, who goes last in the sharing round. */
  owner: boolean;
  /** Joined with the code without being on the owner's room list, and not yet admitted. */
  unlisted: boolean;
  /** How many notes they have written off the record; never the text. */
  notes: number | null;
  /** How many they wrote in 04, counting those deleted unshared at the end of 05; null for
   * someone who joined after 04, and once printed. */
  notes_written: number | null;
  /** In live 04, how many of their notes were written since the prompt appeared; null
   * otherwise. */
  notes_since_prompt: number | null;
  /** Whether they have sealed their first confidence answer: null for someone who joined after
   * 02, and once printed. Never the value. */
  confidence_sealed: boolean | null;
}

/** The live phase's budget and the whole seconds spent in it. */
export interface PhaseClock {
  budget_seconds: number;
  elapsed_seconds: number;
}

/** Time left against the budget; below zero once over. */
export function timeLeft(clock: PhaseClock): number {
  return clock.budget_seconds - clock.elapsed_seconds;
}

export interface Speaker {
  id: number;
  name: string;
}

export interface InOrder extends Speaker {
  owner: boolean;
}

/** A piece shared on the record, with the notes others marked as already saying it. */
export interface ConsolePiece {
  id: number;
  speaker: string;
  text: string;
  also_said: { name: string; text: string }[];
}

export interface ScreenPiece {
  id: number;
  speaker: string;
  text: string;
  /** How many others marked a note as already saying it. */
  also_said: number;
}

export interface PhonePiece {
  id: number;
  speaker: string;
  speaker_id: number;
  text: string;
}

/** The sharing round (05), as one surface sees it; null before 05. */
export interface Round<Piece> {
  /** Fixed on entering 05, the owner last; anyone removed since is left out. */
  order: InOrder[];
  /** Null once everyone in the order has passed in a row: the round is over. */
  speaker: Speaker | null;
  pass: number;
  /** Goes up on every share, pass, Next or skip; a choice sent with an old one is refused. */
  turn: number;
  /** The speaker has shared or passed, and the turn waits for the facilitator's Next. */
  chosen: boolean;
  /** The id of the piece shared on this turn, if any. */
  piece: number | null;
  over: boolean;
  pieces: Piece[];
}

/** The console's round also counts the turns in a row that ended without a share. */
export interface ConsoleRound extends Round<ConsolePiece> {
  passes_in_a_row: number;
  /** How many passes in a row end the round: everyone still in the order, frozen at the end. */
  round_ends_at: number;
  /** The facilitator closed the round: it ends after the current pass. */
  last_pass: boolean;
}

/** The facilitator's question to a piece's author; `closed` once it can no longer be answered. */
export interface BoardQuestion {
  id: number;
  text: string;
  /** The text answer; null while waiting, and for an answer given out loud. */
  answer: string | null;
  /** Answered out loud in the room. */
  aloud: boolean;
  closed: boolean;
}

export interface ConsoleBoardPiece extends ConsolePiece {
  questions: BoardQuestion[];
}

export interface BoardItem<Piece> {
  id: number;
  title: string;
  pieces: Piece[];
}

/** The group board (06b on); null before 06b. Items are in the order of their earliest piece. */
export interface Board<Piece> {
  /** Goes up on every group, split and retitle; a write sent with an old one is refused. */
  version: number;
  items: BoardItem<Piece>[];
}

/** An open question to this phone's contributor about one of their pieces. */
export interface PhoneQuestion {
  id: number;
  /** The text of the piece it asks about. */
  piece: string;
  text: string;
}

/** One item's total, once the votes are revealed. */
export interface VoteResult {
  id: number;
  title: string;
  votes: number;
  /** Equal totals cross first or third place, and the facilitator hasn't decided yet. */
  tied: boolean;
}

/** Choosing the lead (07 on), as every surface sees it; null before 07. */
export interface Vote {
  /** Votes each ballot holds: three, two on a one-item board, none on an empty one. */
  due: number;
  /** How many have voted, a removed contributor's ballot included. */
  in: number;
  /** How many owe a ballot or have cast one; nobody on an empty board. */
  of: number;
  revealed: boolean;
  /** Each item's total, highest first and tied items in board order; null until the reveal. */
  results: VoteResult[] | null;
  /** The items the correction works on, the lead first; null until settled. */
  top: number[] | null;
  /** The tie the facilitator settles next; null before the reveal and once settled. */
  tie: Tie | null;
  /** The watch list, ranked on from the top items; empty until they are settled. */
  watch: { id: number; rank: number; title: string }[];
}

/** A tie after the reveal, the lead's first: at the lead, or across third place. */
export interface Tie {
  place: "lead" | "third";
  /** The tied items, in board order. */
  items: number[];
  /** Each tied item's total. */
  votes: number;
  /** A pair at third place may both go into the correction, making four top items. */
  carry: boolean;
  /** A pair may be revoted, once per press day. */
  revote: boolean;
}

export interface ConsoleVote extends Vote {
  /** The names of who has voted, never what. */
  voted: string[];
  /** While a tie is undecided: for each top place, the items that may fill it. */
  places?: number[][];
  /** The quick revote, once called; null before. */
  revote: ConsoleRevote | null;
}

export interface ConsoleRevote {
  /** The pair, in board order. */
  items: number[];
  in: number;
  of: number;
  shown: boolean;
  /** Each item's revotes, by id; null until shown. */
  counts: Record<string, number> | null;
}

export interface PhoneVote extends Vote {
  items: { id: number; title: string }[];
  /** This phone's own sealed votes; null until it votes. */
  mine: { item: number; votes: number }[] | null;
  /** The quick revote while it is open; null otherwise. */
  revote: { items: { id: number; title: string }[]; mine: number | null } | null;
}

export interface ScreenVote extends Vote {
  /** How many have revoted, while a revote is open; null otherwise. */
  revote: { in: number; of: number } | null;
}

export interface CorrectionPiece {
  id: number;
  speaker: string;
  text: string;
}

export type CorrectionPart = "fix" | "owner" | "sign";

/** A top item in the correction (08 on), with its fix, its owner's name and its sign to watch. */
export interface CorrectionItem {
  id: number;
  title: string;
  pieces: CorrectionPiece[];
  /** The fix or, when the risk is accepted, the reason to accept it. */
  fix: string;
  accepted: boolean;
  owner: string;
  sign: string;
  /** What it still needs before the edition can print (L4). */
  missing: CorrectionPart[];
}

export interface ConsoleCorrectionItem extends CorrectionItem {
  /** The fix owner's contributor id; null for someone not in the room, no owner yet, or once
   * printed. */
  owner_id: number | null;
  /** The item's total votes. */
  votes: number;
}

/** A watch-list item: ranked after the top items, with a sign to watch and no fix or owner. */
export interface WatchItem {
  id: number;
  rank: number;
  title: string;
  sign: string;
}

export interface ConsoleWatchItem extends WatchItem {
  votes: number;
}

/** The correction (08 on); null before 08. Once printed, the edition's items, with no pieces. */
export interface Correction<Item extends CorrectionItem = CorrectionItem, Watched extends WatchItem = WatchItem> {
  /** The top item the screen and phones show; null when there are none, and once printed. */
  working: number | null;
  /** The top items, the lead first. */
  items: Item[];
  watch: Watched[];
}

export type OwnersCall = "proceed" | "modify" | "reconsider";

/** The room totals, computed at print; a total over too few people is null. Records printed
 * before confidence was a percent keep their 1-5 averages and yes counts. */
export interface Totals {
  /** Averages over those who answered both confidence questions, already rounded: whole
   * percents on scale 100, one decimal on scale 5. `of` answered both, and `shift` is after
   * minus before in points; each null on a record printed before it was kept. */
  confidence: { before: string; after: string; scale: 100 | 5; of: number | null; shift: number | null } | null;
  /** The 1-5 average to one decimal; on an older record, how many said yes instead. `asked`
   * is how many were asked, null on a record printed before it was kept. */
  said_everything:
    | { average: string; yes: null; of: number; asked: number | null }
    | { average: null; yes: number; of: number; asked: number | null }
    | null;
}

/** Corrected edition (10), as every surface sees it; null before 10. */
export interface Closing {
  printed: boolean;
  /** The owner's call; null until printed, or when no call was made. */
  call: OwnersCall | null;
  /** Null until printed. */
  totals: Totals | null;
  /** The owner's name with the call; null until printed, and with no owner. */
  owner_name: string | null;
}

/** How many have answered each question, never what; all null once printed. */
export interface ConsoleClosing extends Closing {
  confidence_in: number | null;
  confidence_of: number | null;
  said_in: number | null;
  said_of: number | null;
  call_made: boolean | null;
}

/** All null once printed: the seat they came from is gone. */
export interface PhoneClosing extends Closing {
  /** This contributor answered the opening confidence, so is asked the closing one. */
  ask_confidence: boolean | null;
  confidence_sealed: boolean | null;
  said_sealed: boolean | null;
  /** Whether the owner has made the call; null on any phone but the owner's. */
  call_made: boolean | null;
}

/** How one phase ran: from its start to the next one's, and the last until printing. */
export interface PhaseTaken {
  phase: string;
  name: string;
  budget_minutes: number;
  seconds: number;
}

/** How the session went, kept at print: counts and durations only. */
export interface Metrics {
  people: { joined: number; joined_late: number; removed: number };
  notes: { shared: number; deleted_unshared: number; already_said: number };
  board: { items: number; questions_asked: number; questions_answered: number };
  ballots: { cast: number };
  phases: PhaseTaken[];
  /** Contributors other than the owner who raised a reason the owner hadn't; null over too few. */
  new_voices: { raised: number; of: number } | null;
}

/** L2: the facilitator recorded that the owner replied. */
export interface OwnerReply {
  id: number;
  /** Whose turn it was; null between turns. */
  speaker: string | null;
  at: string;
  acknowledged: boolean;
}

export interface ConsoleState extends PressDaySummary {
  story: string;
  success: string;
  /** Null once printed, as are the other keys only a running press day has. */
  join_code: string | null;
  screen_url: string;
  /** The tunnel's https:// address, or null when no tunnel is running. */
  public_url: string | null;
  phases: Phase[];
  /** When the facilitator ended the printed press day for everyone; null until then. */
  ended_at: string | null;
  /** Writing time left in 04, in whole seconds; null in every other phase. */
  seconds_left: number | null;
  /** Null once printed. */
  phase_clock: PhaseClock | null;
  /** The prompt about "we" shows once this much writing time is left. */
  prompt_at_seconds_left: number;
  /** The configured writing time for 04, in whole seconds. */
  writing_seconds: number;
  here: number;
  confidence_sealed: number | null;
  confidence_expected: number | null;
  /** L3: the current phase is this many whole minutes past its budget; null within it. */
  /** With the correction's minutes left once the phases so far have run; null from 08 on. */
  over_time: { phase: Phase; minutes: number; correction_minutes: { left: number; of: number } | null } | null;
  round: ConsoleRound | null;
  board: Board<ConsoleBoardPiece> | null;
  vote: ConsoleVote | null;
  correction: Correction<ConsoleCorrectionItem, ConsoleWatchItem> | null;
  closing: ConsoleClosing | null;
  /** Null until printed. */
  metrics: Metrics | null;
  owner_replies: OwnerReply[];
  /** Active contributors; once printed, everyone who took part. */
  contributors: ConsoleContributor[];
  /** Whether Advance may move on from the live phase; when it may not, why, in the order the
   * hints read. On the last phase it isn't allowed and nothing blocks it. */
  advance: { allowed: boolean; blocked_by: string[] };
  /** Live in 04: who the round would take, in order, if it started now, the owner last once
   * marked; null in every other phase and once printed. */
  next_order: NextInOrder[] | null;
  /** The contributor who joined with the email of the account that prepared the pre-mortem. */
  recognised_owner: number | null;
}

export interface NextInOrder {
  id: number;
  name: string;
  owner: boolean;
}

export interface NewPressDay {
  decision_name: string;
  edition_date: string;
  story: string;
  success?: string;
}

export interface Note {
  id: number;
  text: string;
  /** Shared on this contributor's turn: on the record. */
  shared: boolean;
  /** The piece this note was marked as already saying, if any: on the record too. */
  already_said: number | null;
  /** Written once the prompt about what we did had appeared. */
  since_prompt: boolean;
}

export interface ConfidenceCount {
  in: number;
  of: number;
}

export interface JoinedPhoneState {
  removed: false;
  moved?: undefined;
  /** This contributor's id, as the round's order and speaker give it. */
  id: number;
  /** Joined after 02. */
  joined_late: boolean;
  /** Joined late and not yet let in by the facilitator; false once printed. */
  waiting: boolean;
  /** Null once printed, with the rejoin code and the other keys only a running press day has. */
  join_code: string | null;
  name: string;
  rejoin_code: string | null;
  decision_name: string;
  edition_date: string;
  story: string;
  success: string;
  /** The pre-mortem owner's account name and the facilitator's; null for a press day made by
   * hand. */
  plan_owner_name: string | null;
  facilitator_name: string | null;
  /** The pre-mortem's owner agreed to go last and not to rebut. */
  owner_pledged: boolean;
  /** At print the owner keeps who raised each top item: a press day opened from a pre-mortem. */
  keeps_authors: boolean;
  phase: Phase;
  ended_at: string | null;
  seconds_left: number | null;
  /** Null once printed. */
  phase_clock: PhaseClock | null;
  /** The prompt about "we" shows once this much writing time is left. */
  prompt_at_seconds_left: number;
  confidence_sealed: boolean | null;
  /** In 02, how many who joined on time have saved their confidence; null otherwise. */
  confidence_count: ConfidenceCount | null;
  owner: boolean;
  /** For the owner in 02, the room their pre-mortem planned, by name in order; null otherwise. */
  owner_order: string[] | null;
  round: Round<PhonePiece> | null;
  /** The oldest question to this contributor still waiting for an answer. */
  question: PhoneQuestion | null;
  vote: PhoneVote | null;
  correction: Correction | null;
  closing: PhoneClosing | null;
  /** This contributor's own notes, in the order they put them: most important first. */
  notes: Note[];
}

/** `moved`: another browser has taken this browser's place with its rejoin code. */
export type PhoneState =
  | { removed: true; moved?: undefined }
  | { moved: true; removed?: undefined }
  | JoinedPhoneState;

/** A console reply to "New rejoin code", the one place the code is shown. */
export interface IssuedRejoinCode extends ConsoleState {
  issued_rejoin_code: { name: string; code: string };
}

export interface ScreenState {
  decision_name: string;
  edition_date: string;
  story: string;
  success: string;
  /** Null once printed. */
  join_code: string | null;
  /** The only names the screen carries before 05; null for a press day made by hand. */
  plan_owner_name: string | null;
  facilitator_name: string | null;
  phase: Phase;
  ended_at: string | null;
  seconds_left: number | null;
  /** Null once printed. */
  phase_clock: PhaseClock | null;
  /** The configured writing time for 04, in whole seconds. */
  writing_seconds: number;
  /** The seconds left in 04 when the prompt about what we did appears. */
  prompt_at_seconds_left: number;
  /** In live 04, the room's notes so far; null otherwise. Never whose. */
  notes_so_far: number | null;
  here: number;
  round: Round<ScreenPiece> | null;
  board: Board<ScreenPiece> | null;
  vote: ScreenVote | null;
  correction: Correction | null;
  closing: Closing | null;
}

export async function listPressDays(): Promise<PressDaySummary[]> {
  return (await request<{ press_days: PressDaySummary[] }>("/api/press-days/")).press_days;
}

export function createPressDay(details: NewPressDay): Promise<ConsoleState> {
  return post<ConsoleState>("/api/press-days/", details);
}

export function consoleState(id: number): Promise<ConsoleState> {
  return request<ConsoleState>(`/api/press-days/${id}/`);
}

/** Move on from the phase the console is showing; refused if the press day has moved on. */
export function advance(id: number, showing: string): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/advance/`, { phase: showing });
}

export function markOwner(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/owner/`, { contributor: contributorId });
}

/** Move to the next speaker; before the speaker chose, it counts as their pass. */
export function nextSpeaker(id: number, turn: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/turn/next/`, { turn });
}

export function ownerReplied(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/owner-replied/`);
}

export function acknowledgeOwnerReply(id: number, replyId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/owner-replied/${replyId}/acknowledge/`);
}

/** Move `pieces` into a new item titled `title`; items left empty go. */
export function groupPieces(id: number, version: number, pieces: number[], title: string): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/board/group/`, { version, pieces, title });
}

/** Take a piece out of its group into an item of its own. */
export function keepSeparate(id: number, version: number, piece: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/board/split/`, { version, piece });
}

export function retitleItem(id: number, version: number, item: number, title: string): Promise<ConsoleState> {
  return send<ConsoleState>("PATCH", `/api/press-days/${id}/board/items/${item}/`, { version, title });
}

export function askAuthor(id: number, piece: number, question: string): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/board/questions/`, { piece, question });
}

export function revealVotes(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/reveal/`);
}

/** Put both items of a pair tied at third place into the correction, giving four top items. */
export function carryBoth(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/carry/`);
}

/** Ask each phone for one vote between the tied pair. */
export function callRevote(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/revote/`);
}

/** Show the revote's counts, once everyone has revoted. */
export function showRevote(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/revote/show/`);
}

/** Settle a tie: the top items in order, the lead first. */
export function breakTie(id: number, top: number[]): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/tie-break/`, { top });
}

/** One field of a top item's correction: a fix (or reason), whether the risk is accepted, a sign
 * to watch, or its owner, by contributor id for someone in the room or by name for someone who
 * isn't. */
export type CorrectionChange =
  | { fix: string }
  | { accepted: boolean }
  | { sign: string }
  | { owner_id: number }
  | { owner_name: string };

export function saveCorrection(id: number, item: number, change: CorrectionChange): Promise<ConsoleState> {
  return send<ConsoleState>("PATCH", `/api/press-days/${id}/correction/${item}/`, change);
}

/** End the sharing round after the current pass. */
export function closeRound(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/round/close/`);
}

/** Show this top item on the screen and the phones. */
export function workOn(id: number, item: number): Promise<ConsoleState> {
  return send<ConsoleState>("PUT", `/api/press-days/${id}/correction/working/`, { item });
}

export function printEdition(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/close/`);
}

/** End the printed press day for everyone. */
export function endPressDay(id: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/end/`);
}

export function removeContributor(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/contributors/${contributorId}/remove/`);
}

export function admitContributor(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/contributors/${contributorId}/admit/`);
}

export function acknowledgeLateJoin(id: number, contributorId: number): Promise<ConsoleState> {
  return post<ConsoleState>(`/api/press-days/${id}/contributors/${contributorId}/acknowledge/`);
}

export function issueRejoinCode(id: number, contributorId: number): Promise<IssuedRejoinCode> {
  return post<IssuedRejoinCode>(`/api/press-days/${id}/contributors/${contributorId}/rejoin-code/`);
}

/** Join, or with `rejoinCode` take back the place of whoever joined with that email. */
export function join(code: string, name: string, email: string, rejoinCode?: string): Promise<PhoneState> {
  return post<PhoneState>(
    "/api/join/",
    rejoinCode ? { code, name, email, rejoin_code: rejoinCode } : { code, name, email },
  );
}

/** A printed edition this phone's email took part in, as its list shows it. */
export interface EditionSummary {
  id: number;
  decision_name: string;
  edition_date: string;
  printed_at: string;
}

/** A printed edition as a phone rereads it: no pieces, votes or emails. */
export interface PastEdition {
  decision_name: string;
  edition_date: string;
  printed_at: string;
  call: OwnersCall | null;
  totals: Totals | null;
  items: { id: number; title: string; fix: string; accepted: boolean; owner: string; sign: string }[];
}

/** The printed editions this browser's email took part in, newest first. */
export async function listEditions(): Promise<EditionSummary[]> {
  return (await request<{ editions: EditionSummary[] }>("/api/phone/editions/")).editions;
}

export function getEdition(id: number): Promise<PastEdition> {
  return request<PastEdition>(`/api/phone/editions/${id}/`);
}

/** This browser's place in a press day; a 404 means it hasn't joined one. */
export function phoneState(): Promise<PhoneState> {
  return request<PhoneState>("/api/phone/");
}

export function screenState(token: string): Promise<ScreenState> {
  return request<ScreenState>(`/api/screen/${encodeURIComponent(token)}/`);
}

export function sealConfidence(confidence: number): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/confidence/", { confidence });
}

export function addNote(text: string): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/notes/", { text });
}

export function editNote(id: number, text: string): Promise<PhoneState> {
  return send<PhoneState>("PATCH", `/api/phone/notes/${id}/`, { text });
}

export function deleteNote(id: number): Promise<PhoneState> {
  return send<PhoneState>("DELETE", `/api/phone/notes/${id}/`);
}

export function moveNote(id: number, position: number): Promise<PhoneState> {
  return post<PhoneState>(`/api/phone/notes/${id}/position/`, { position });
}

export function shareNote(turn: number, note: number): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/turn/", { turn, note });
}

export function passTurn(turn: number): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/turn/", { turn, pass: true });
}

export function markAlreadySaid(note: number, piece: number): Promise<PhoneState> {
  return post<PhoneState>(`/api/phone/notes/${note}/already-said/`, { piece });
}

export function undoAlreadySaid(note: number): Promise<PhoneState> {
  return send<PhoneState>("DELETE", `/api/phone/notes/${note}/already-said/`);
}

export function answerQuestion(question: number, text: string): Promise<PhoneState> {
  return post<PhoneState>(`/api/phone/questions/${question}/answer/`, { text });
}

/** Tell the facilitator the answer will be given out loud. */
export function answerAloud(question: number): Promise<PhoneState> {
  return post<PhoneState>(`/api/phone/questions/${question}/answer/`, { aloud: true });
}

/** Seal this phone's votes: item id to 1 or 2, adding up to the votes due. */
export function castVotes(votes: Record<number, number>): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/votes/", { votes });
}

/** This phone's one revote, for one of the tied pair. */
export function castRevote(item: number): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/revote/", { item });
}

/** Seals "Said everything?" (1-5), with the closing confidence (0-100) when it is asked. */
export function answerClosing(answer: { said_everything: number; confidence?: number }): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/closing/", answer);
}

export function makeCall(call: OwnersCall): Promise<PhoneState> {
  return post<PhoneState>("/api/phone/owners-call/", { call });
}
