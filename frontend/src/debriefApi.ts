import { type OwnersCall, request, type Totals } from "./api";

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

/** The owner's private debrief of a printed press day. */
export interface Debrief {
  decision_name: string;
  /** The locked press date, which the next editions count from. */
  press_date: string;
  /** The name the owner joined press day with, which fixes were assigned by. */
  owner_name: string;
  call: OwnersCall | null;
  items: DebriefItem[];
  totals: Totals;
  /** Notes written privately and deleted unshared after the sharing round. */
  off_the_record: number;
  measures: {
    /** Notes written from Off the record's prompt on; null on a record printed before it was kept. */
    after_prompt: number | null;
    /** Of the others, how many raised something the owner hadn't; null under the minimum. */
    new_voices: { raised: number; of: number } | null;
    /** Top items with a fix, not an accepted risk. */
    plan_changes: number;
  };
  dates: { follow_ups: string; follow_up_edition: string; go_no_go: string; edition_day: string };
}

/** The debrief; a 409 until the press day opened from the pre-mortem has printed. */
export function getDebrief(id: number): Promise<Debrief> {
  return request<Debrief>(`/api/pre-mortems/${id}/debrief/`);
}
