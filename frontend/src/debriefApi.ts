import { type FollowUps, type GoNoGoCall, type OwnersCall, post, put, request, type Totals } from "./api";

/** An item of the printed edition: a top item, or one on the watch list with no fix or owner. */
export interface DebriefItem {
  id: number;
  /** 1 is the lead. */
  rank: number;
  title: string;
  /** The fix, or for an accepted risk the reason it is accepted. */
  fix: string;
  accepted: boolean;
  sign: string;
  /** The fix's owner by name, as the correction assigned it. */
  owner_name: string;
  watch: boolean;
  /** Who raised a top item, in board order; only the owner's debrief carries it. */
  raised_by: { id: number; name: string }[];
}

export type FixStatus = "done" | "under_way" | "not_started";
export type SignStatus = "yes" | "partly" | "no" | "early";

/** What the owner saved at each check-in, by item id; empty until saved. */
export interface CheckIns {
  follow_up: { saved_at: string | null; fixes: Record<string, FixStatus> };
  gonogo: {
    saved_at: string | null;
    call: GoNoGoCall | null;
    note: string;
    signs: Record<string, SignStatus>;
    fixes: Record<string, FixStatus>;
  };
}

/** Edition day as the owner has marked it so far, and the people behind the top items whose
 * signs came true at least partly. */
export interface EditionDay {
  /** Set once, when the owner finishes edition day; nothing saves after it. */
  closed_at: string | null;
  /** The signs answered so far, by item id, each with what the owner saw. */
  signs: Record<string, { status: SignStatus; note: string }>;
  unpredicted: string[];
  summary: string;
  /** Each contributor once, by id, with the ids of their items that came true in rank order. */
  people: { id: number; name: string; items: number[] }[];
}

/** The owner's private debrief of a printed press day. */
export interface Debrief {
  decision_name: string;
  /** The date the owner commits to the decision. */
  commitment_date: string;
  /** The locked press date, which the next editions count from. */
  press_date: string;
  /** The name the owner joined press day with, which fixes were assigned by. */
  owner_name: string;
  call: OwnersCall | null;
  items: DebriefItem[];
  totals: Totals;
  /** Notes written privately and deleted unshared after the sharing round. */
  off_the_record: number;
  /** Pieces shared in the room. */
  shared: number;
  /** Contributors kept on the record: everyone who took part and wasn't removed. */
  contributors: number;
  measures: {
    /** Notes written from Off the record's prompt on; null on a record printed before it was kept. */
    after_prompt: number | null;
    /** Of the others, how many raised something the owner hadn't; null under the minimum. */
    new_voices: { raised: number; of: number } | null;
    /** Top items with a fix, not an accepted risk. */
    plan_changes: number;
  };
  dates: { follow_ups: string; follow_up_edition: string; go_no_go: string; edition_day: string };
  follow_ups: FollowUps;
  check_ins: CheckIns;
  edition_day: EditionDay;
}

/** The debrief; a 409 until the press day opened from the pre-mortem has printed. */
export function getDebrief(id: number): Promise<Debrief> {
  return request<Debrief>(`/api/pre-mortems/${id}/debrief/`);
}

/** Records that the follow-ups went out; the first time stands. Answers with the debrief. */
export function markFollowUpsSent(id: number): Promise<Debrief> {
  return post<Debrief>(`/api/pre-mortems/${id}/follow-ups/`);
}

/** Saves where each fix stands at the follow-up edition. Answers with the debrief. */
export function saveFollowUpEdition(id: number, fixes: Record<string, FixStatus>): Promise<Debrief> {
  return put<Debrief>(`/api/pre-mortems/${id}/follow-up-edition/`, { fixes });
}

export interface GoNoGo {
  signs: Record<string, SignStatus>;
  fixes: Record<string, FixStatus>;
  call: GoNoGoCall;
  note: string;
}

/** Saves go/no-go, replacing an earlier save. Answers with the debrief. */
export function saveGoNoGo(id: number, gonogo: GoNoGo): Promise<Debrief> {
  return put<Debrief>(`/api/pre-mortems/${id}/go-no-go/`, gonogo);
}

export interface EditionDaySave {
  signs: Record<string, SignStatus>;
  notes: Record<string, string>;
  unpredicted: string[];
  summary: string;
}

/** Saves edition day so far, replacing an earlier save; a 409 once closed. */
export function saveEditionDay(id: number, body: EditionDaySave): Promise<EditionDay> {
  return put<EditionDay>(`/api/pre-mortems/${id}/edition-day/`, body);
}

/** Closes the story; a 409 when it already is. */
export function finishEditionDay(id: number): Promise<EditionDay> {
  return post<EditionDay>(`/api/pre-mortems/${id}/edition-day/finish/`);
}
