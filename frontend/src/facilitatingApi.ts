// The facilitator's side of a pre-mortem whose invite they accepted.
import { type KeptHold, post, type Practice, type PressDayTime, request } from "./api";

/** A pre-mortem the signed-in account facilitates, as their home lists it. */
export interface Facilitated {
  id: number;
  name: string;
  owner: string;
  press_date: string | null;
  press_start: string | null;
  press_minutes: number | null;
  n: number;
  confirmed: boolean;
}

/** What the facilitator sees of a pre-mortem they facilitate: the room by name and team only. */
export interface FacilitatedDetail {
  id: number;
  name: string;
  decision: string;
  success: string;
  commitment_date: string;
  edition_date: string;
  owner: string;
  pledged: boolean;
  room: { name: string; team: string }[];
  skeptic: string | null;
  outsider: string | null;
  holds: KeptHold[];
  schedule: PressDayTime & { n: number; budget_minutes: number };
  practice: Practice;
  confirmed_at: string | null;
  /** How many of the story checks D0-D7 pass. */
  story_passed: number;
  writing_seconds: number;
}

export async function listFacilitating(): Promise<Facilitated[]> {
  return (await request<{ pre_mortems: Facilitated[] }>("/api/facilitating/")).pre_mortems;
}

export function getFacilitated(id: number): Promise<FacilitatedDetail> {
  return request<FacilitatedDetail>(`/api/facilitating/${id}/`);
}

/** Record the practice run done or skipped; either replaces the other. */
export function recordPractice(id: number, practice: "done" | "skipped"): Promise<FacilitatedDetail> {
  return post<FacilitatedDetail>(`/api/facilitating/${id}/practice/`, { practice });
}

/** Confirm the setup; the first time confirmed stays. */
export function confirmSetup(id: number): Promise<FacilitatedDetail> {
  return post<FacilitatedDetail>(`/api/facilitating/${id}/confirm/`, { confirm: true });
}
