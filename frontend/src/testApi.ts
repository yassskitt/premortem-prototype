import { act, fireEvent, screen, within } from "@testing-library/react";

import type { ConsoleCorrectionItem, ConsolePiece, ConsoleRound, ConsoleState, JoinedPhoneState, PastEdition, Phase, PhoneState, PreMortem, Round, ScreenState } from "./api";
import type { Debrief } from "./debriefApi";
import type { FacilitatedDetail } from "./facilitatingApi";

type Handler = (body: unknown) => Response | Promise<Response>;

export interface Call {
  method: string;
  url: string;
  body: unknown;
  csrf: string | null;
}

/** Answer fetch from a table of "METHOD /path" handlers; anything else is a 500. */
export function stubApi(routes: Record<string, Handler>): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
      calls.push({ method, url, body, csrf: new Headers(init?.headers).get("X-CSRFToken") });
      const handler = routes[`${method} ${url}`];
      return handler ? handler(body) : Response.json({ error: `unexpected ${method} ${url}` }, { status: 500 });
    }),
  );
  return calls;
}

export function visit(path: string): void {
  window.history.replaceState(null, "", path);
}

/** Use fake timers for setTimeout only; fetch's own plumbing keeps running for real. */
export function useFakePolling(): void {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
}

/** Let fake time pass, and everything it sets off settle. */
export async function wait(ms: number): Promise<void> {
  await act(() => vi.advanceTimersByTimeAsync(ms));
}

export const PHASES: Phase[] = [
  { code: "02", name: "Before we start" },
  { code: "03", name: "The headline" },
  { code: "04", name: "Off the record" },
  { code: "05", name: "On the record" },
  { code: "06b", name: "Putting it together" },
  { code: "07", name: "Choosing the lead" },
  { code: "08", name: "The correction" },
  { code: "10", name: "Corrected edition" },
];

export function phase(code: string): Phase {
  const found = PHASES.find((p) => p.code === code);
  if (!found) throw new Error(`no phase ${code}`);
  return found;
}

/** The console state's `advance` when the server refuses to move on, with its hints. */
export function blocked(...hints: string[]): ConsoleState["advance"] {
  return { allowed: false, blocked_by: hints };
}

export function consoleData(changes: Partial<ConsoleState> = {}): ConsoleState {
  return {
    id: 7,
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    join_code: "ABC234",
    screen_url: "/screen/tok/",
    public_url: null,
    phase: phase("02"),
    printed_at: null,
    ended_at: null,
    phases: PHASES,
    seconds_left: null,
    prompt_at_seconds_left: 150,
    writing_seconds: 300,
    here: 0,
    confidence_sealed: 0,
    confidence_expected: 0,
    over_time: null,
    phase_clock: null,
    round: null,
    board: null,
    vote: null,
    correction: null,
    closing: null,
    metrics: null,
    owner_replies: [],
    contributors: [],
    advance: { allowed: true, blocked_by: [] },
    next_order: null,
    recognised_owner: null,
    ...changes,
  };
}

/** A server holding this phone's state; each route's answer becomes the state polls then see. */
export function phoneApi(
  state: PhoneState,
  routes: Record<string, (body: unknown) => PhoneState> = {},
) {
  const server = { state };
  const handlers = Object.fromEntries(
    Object.entries(routes).map(([route, answer]) => [
      route,
      (body: unknown) => {
        server.state = answer(body);
        return Response.json(server.state);
      },
    ]),
  );
  return stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(server.state),
    "GET /api/phone/editions/": () => Response.json({ editions: [] }),
    ...handlers,
  });
}

/** The query's result once the stubbed requests have answered; retried on real time, so a slow
 * machine waits rather than failing. */
export function shown<T>(query: () => T): Promise<T> {
  return vi.waitFor(async () => {
    await wait(0);
    return query();
  }, 4000);
}

/** A server holding the console's state for press day 7; each route's changes become the state
 * polls then see. A route that answers with a Response, such as a refusal, changes nothing. */
export function consoleApi(
  initial: Partial<ConsoleState>,
  routes: Record<string, (body: unknown) => Partial<ConsoleState> | Response> = {},
) {
  const server = { state: consoleData(initial) };
  const handlers = Object.fromEntries(
    Object.entries(routes).map(([route, change]) => [
      route,
      (body: unknown) => {
        const changed = change(body);
        if (changed instanceof Response) return changed;
        server.state = { ...server.state, ...changed };
        return Response.json(server.state);
      },
    ]),
  );
  const calls = stubApi({
    "GET /api/press-days/7/": () => Response.json(server.state),
    ...handlers,
  });
  return { server, calls };
}

/** The sharing round's order as the console, phones and screen get it: Ana is the owner, so last. */
export const ORDER_BEN = { id: 2, name: "Ben", owner: false };
export const ORDER_CY = { id: 3, name: "Cy", owner: false };
export const ORDER_ANA = { id: 1, name: "Ana", owner: true };

export function round<Piece>(
  pieces: Piece[],
  changes: Partial<Round<Piece>> = {},
): Round<Piece> {
  return {
    order: [ORDER_BEN, ORDER_CY, ORDER_ANA],
    speaker: { id: 2, name: "Ben" },
    pass: 1,
    turn: 4,
    chosen: false,
    piece: null,
    over: false,
    pieces,
    ...changes,
  };
}

/** The round as the console sees it: by default, nobody has passed yet. */
export function consoleRound(
  pieces: ConsolePiece[],
  changes: Partial<ConsoleRound> = {},
): ConsoleRound {
  return { ...round(pieces), passes_in_a_row: 0, round_ends_at: 3, last_pass: false, ...changes };
}

/** A console contributor's fields other than id, name and owner. */
export const PERSON = {
  email: "someone@example.com",
  joined_late: false, removed: false,
  late_acknowledged: false,
  unlisted: false,
  locked: false,
  notes: 0,
  notes_written: 0, notes_since_prompt: null,
  confidence_sealed: true,
};

export const CONSOLE_ANA = { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, unlisted: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: true };

export const CONSOLE_BEN = { id: 2, name: "Ben", email: "ben@example.com", joined_late: true, removed: false, late_acknowledged: false, locked: false, owner: false, unlisted: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: null };

/** A server holding one press day; tests change `server.state` to stand for other people. */
export function consoleServer(initial: Partial<ConsoleState> = {}) {
  const server = { state: consoleData(initial) };
  const calls = stubApi({
    "GET /api/press-days/7/": () => Response.json(server.state),
    "POST /api/press-days/7/advance/": (body) => {
      if ((body as { phase: string }).phase !== server.state.phase.code) {
        return Response.json({ error: "the press day has already moved on" }, { status: 409 });
      }
      server.state = { ...server.state, phase: phase("03") };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/1/remove/": () => {
      server.state = { ...server.state, here: 1, contributors: server.state.contributors.filter((c) => c.id !== 1) };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/1/rejoin-code/": () => {
      const contributors = server.state.contributors.map((c) => (c.id === 1 ? { ...c, locked: false } : c));
      server.state = { ...server.state, contributors };
      return Response.json({ ...server.state, issued_rejoin_code: { name: "Ana", code: "N3W2CD" } });
    },
    "POST /api/press-days/7/owner/": (body) => {
      const owner = (body as { contributor: number }).contributor;
      const contributors = server.state.contributors.map((c) => ({ ...c, owner: c.id === owner }));
      server.state = { ...server.state, contributors };
      return Response.json(server.state);
    },
    "POST /api/press-days/7/contributors/2/acknowledge/": () => {
      const contributors = server.state.contributors.map((c) => (c.id === 2 ? { ...c, late_acknowledged: true } : c));
      server.state = { ...server.state, contributors };
      return Response.json(server.state);
    },
  });
  return { server, calls };
}

export const VALUES_SEALED = "Values are sealed.";

export const BEFORE_WE_START_SCRIPT =
  "Take two minutes to read the story on your phone. Then rate, privately, how confident you are this plan will succeed. Nobody sees your number, not me, not the owner. The room only sees the total, at the end.";

export const WHO_NOT_WHAT = "You see who has rated, never what. The room sees only the total shift, at close.";

export const COUNTS_ONLY = "Counts only. You never see a note until it goes on the record.";

export const REPLIES_LOCKED = "Replies stay locked until everyone passes in a row.";

export const CUE = "State it as fact, not a question. No “what if” or “imagine”. The room's job is to put the pieces together.";

export const CONSOLE_WRITING: Partial<ConsoleState> = {
  phase: phase("04"),
  seconds_left: 151,
  here: 2,
  contributors: [
    { ...CONSOLE_ANA, notes: 3, notes_since_prompt: 0 },
    { ...CONSOLE_BEN, notes: 0, notes_since_prompt: 0 },
  ],
};

export const JOINED_PHONE: JoinedPhoneState = {
  removed: false,
  id: 1,
  joined_late: false,
  waiting: false,
  join_code: "ABC234",
  name: "Ana",
  rejoin_code: "K7M4QZ",
  ended_at: null,
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  plan_owner_name: null,
  facilitator_name: null,
  owner_pledged: false,
  keeps_authors: false,
  phase: phase("02"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: false,
  confidence_count: null,
  owner: false,
  owner_order: null,
  round: null,
  question: null,
  vote: null,
  correction: null,
  closing: null,
  notes: [],
};

/** A server where this browser has joined as `state`, or not at all when it is null, and whose
 * email took part in `editions`. */
export function joinPhoneApi(state: PhoneState | null, editions: PastEdition[] = []) {
  const server = { state, editions };
  const summaries = () =>
    server.editions.map((e, i) => ({
      id: 100 + i,
      decision_name: e.decision_name,
      edition_date: e.edition_date,
      printed_at: e.printed_at,
    }));
  const calls = stubApi({
    "GET /api/phone/editions/": () => Response.json({ editions: summaries() }),
    ...Object.fromEntries(
      editions.map((e, i) => [`GET /api/phone/editions/${100 + i}/`, () => Response.json(e)]),
    ),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "not joined" }, { status: 404 }),
    "POST /api/join/": (body) => {
      const { code, name } = body as { code: string; name: string };
      if (!["ABC234", "XYZ789"].includes(code)) {
        return Response.json({ error: "No press day has that code." }, { status: 404 });
      }
      server.state = { ...JOINED_PHONE, join_code: code, name };
      return Response.json(server.state, { status: 201 });
    },
  });
  return { server, calls };
}

export const STANDBY = "Your notes open when the facilitator starts the clock. Only you can see them.";

export const SCREEN_ROOM: ScreenState = {
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  join_code: "ABC234",
  plan_owner_name: null,
  facilitator_name: null,
  phase: phase("02"),
  ended_at: null,
  seconds_left: null,
  phase_clock: null,
  writing_seconds: 300,
  prompt_at_seconds_left: 150,
  notes_so_far: null,
  here: 3,
  round: null,
  board: null,
  vote: null,
  correction: null,
  closing: null,
};

export function roomScreenApi(state: ScreenState | null) {
  const server = { state };
  const calls = stubApi({
    "GET /api/screen/tok/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "No press day here." }, { status: 404 }),
  });
  return { server, calls };
}

export const NOTES_DELETED = "Unshared notes are deleted after the sharing round. Only the count is kept.";

export const CONSOLE_ROOM = [
  { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: true, unlisted: false, notes: 2, notes_written: 2, notes_since_prompt: null, confidence_sealed: true },
  { id: 2, name: "Ben", email: "ben@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, unlisted: false, notes: 1, notes_written: 1, notes_since_prompt: null, confidence_sealed: true },
];

export function correctionItem(id: number, title: string, changes: Partial<ConsoleCorrectionItem> = {}): ConsoleCorrectionItem {
  const filled = { fix: "", accepted: false, owner: "", owner_id: null, sign: "", votes: 0, ...changes };
  const missing = (["fix", "owner", "sign"] as const).filter((part) => !filled[part]);
  return {
    id,
    title,
    pieces: [{ id: id * 10, speaker: "Ben", text: `${title}, said Ben` }],
    missing,
    ...filled,
  };
}

export const ITEM_HIRED = correctionItem(1, "We hired late");
export const ITEM_TESTED = correctionItem(2, "Nobody tested", {
  fix: "Test in March",
  owner: "Ben",
  owner_id: 2,
  sign: "No test plan by March 1",
});

export const ITEM_LATE = correctionItem(3, "The lease ran late", {
  fix: "Sign by June",
  accepted: true,
  owner: "Dee",
});

export function sent(calls: { url: string; method: string; body: unknown }[], url: string) {
  return calls.filter((c) => c.url === url && c.method !== "GET").map((c) => c.body);
}

export const SCREEN_IN_08: ScreenState = {
  ...SCREEN_ROOM,
  phase: phase("08"),
  here: 2,
  correction: { working: 1, items: [ITEM_HIRED, ITEM_TESTED], watch: [] },
};

export function visitScreen(state: ScreenState) {
  visit("/screen/tok/");
  const server = { state };
  stubApi({ "GET /api/screen/tok/": () => Response.json(server.state) });
  return server;
}

/** Ben's phone once he has sealed his first confidence answer. */
export const BENS_PHONE: JoinedPhoneState = { ...JOINED_PHONE, id: 2, name: "Ben", confidence_sealed: true };

export const BENS_PHONE_IN_08: JoinedPhoneState = {
  ...BENS_PHONE,
  phase: phase("08"),
  correction: { working: 2, items: [ITEM_HIRED, ITEM_TESTED], watch: [] },
};

/** A press day in 08 with every earlier phase's record filled in. Ben joined in 05. */
export function inEight(): Partial<ConsoleState> {
  return {
    phase: phase("08"),
    here: 2,
    confidence_sealed: 1,
    confidence_expected: 1,
    contributors: [
      { ...CONSOLE_ANA, owner: true, notes: 0, notes_written: 2, notes_since_prompt: null },
      { ...CONSOLE_BEN, notes: 0, notes_written: null, notes_since_prompt: null },
    ],
    round: {
      order: [{ id: 1, name: "Ana", owner: true }],
      speaker: null,
      pass: 2,
      turn: 3,
      chosen: false,
      piece: null,
      over: true,
      pieces: [{ id: 20, speaker: "Ana", text: "We hired late", also_said: [] }],
      passes_in_a_row: 1,
      round_ends_at: 1,
      last_pass: false,
    },
    board: {
      version: 2,
      items: [
        {
          id: 1,
          title: "Hiring",
          pieces: [
            {
              id: 20,
              speaker: "Ana",
              text: "We hired late",
              also_said: [],
              questions: [{ id: 5, text: "How late?", answer: "Two months", aloud: false, closed: false }],
            },
          ],
        },
      ],
    },
    vote: {
      due: 2,
      in: 1,
      of: 1,
      revealed: true,
      results: [{ id: 1, title: "Hiring", votes: 2, tied: false }],
      top: [1],
      voted: ["Ana"],
      tie: null,
      revote: null,
      watch: [],
    },
    correction: {
      working: 1,
      items: [
        {
          id: 1,
          title: "Hiring",
          pieces: [{ id: 20, speaker: "Ana", text: "We hired late" }],
          fix: "Hire in January",
          accepted: false,
          owner: "Ana",
          owner_id: 1,
          votes: 2,
          sign: "No offers out by February",
          missing: [],
        },
      ],
      watch: [],
    },
  };
}


/** The main column, which shows the phase looked at; the sidebar is outside it. */
export function mainColumn(): HTMLElement {
  return screen.getByRole("heading", { level: 1 }).closest("section")!;
}

export function lookBack(name: string) {
  fireEvent.click(screen.getByRole("button", { name: `Look back at ${name}` }));
}

/** Every control in the main column but the look-back navigation itself. */
export function writingControls(): HTMLElement[] {
  const column = within(mainColumn());
  const navigation = /^(Previous phase|Next phase|Back to live: .*)$/;
  return [
    ...column.queryAllByRole("button").filter((b) => !navigation.test(b.textContent ?? "")),
    ...column.queryAllByRole("textbox"),
    ...column.queryAllByRole("checkbox"),
    ...column.queryAllByRole("combobox"),
  ];
}


/** A press day printed at the end of the demo: Ben removed, Dee joined late, 05 ran over. */
export function printedState(): Partial<ConsoleState> {
  const seatless = { late_acknowledged: null, locked: null, notes: null, notes_written: null, notes_since_prompt: null, confidence_sealed: null };
  return {
    phase: phase("10"),
    printed_at: "2027-04-01T12:00:00+00:00",
    join_code: null,
    public_url: "https://room.example",
    here: 2,
    confidence_sealed: null,
    confidence_expected: null,
    contributors: [
      { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, owner: true, unlisted: false, ...seatless },
      { id: 2, name: "Ben", email: "ben@example.com", joined_late: false, removed: true, owner: false, unlisted: false, ...seatless },
      { id: 4, name: "Dee", email: "dee@example.com", joined_late: true, removed: false, owner: false, unlisted: false, ...seatless },
    ],
    correction: {
      working: null,
      items: [
        { id: 31, title: "Hiring", pieces: [], fix: "Hire in January", accepted: false, owner: "Ana", owner_id: null, sign: "No offers", missing: [], votes: 5 },
        { id: 32, title: "Testing", pieces: [], fix: "Test in March", accepted: false, owner: "Dee", owner_id: null, sign: "No plan", missing: [], votes: 1 },
      ],
      watch: [],
    },
    closing: {
      printed: true,
      call: "proceed",
      totals: { confidence: null, said_everything: null },
      owner_name: "Ana",
      confidence_in: null,
      confidence_of: null,
      said_in: null,
      said_of: null,
      call_made: null,
    },
    metrics: {
      people: { joined: 3, joined_late: 1, removed: 1 },
      notes: { shared: 7, deleted_unshared: 2, already_said: 1 },
      board: { items: 4, questions_asked: 2, questions_answered: 1 },
      ballots: { cast: 3 },
      phases: [
        { phase: "02", name: "Before we start", budget_minutes: 3, seconds: 179 },
        { phase: "05", name: "On the record", budget_minutes: 15, seconds: 1020 },
        { phase: "10", name: "Corrected edition", budget_minutes: 5, seconds: 359 },
      ],
      new_voices: null,
    },
  };
}

/** Each of `strings` appears in `text`, each after the one before. */
export function expectInOrder(text: string, strings: string[]) {
  let from = 0;
  for (const s of strings) {
    const at = text.indexOf(s, from);
    expect(at, `"${s}" after position ${from}`).toBeGreaterThanOrEqual(0);
    from = at + s.length;
  }
}

/** A pre-mortem as its facilitator reads it, accepted but not yet practised or confirmed. */
export const FACILITATED: FacilitatedDetail = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Move to usage-based pricing",
  success: "Live, with churn flat.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  owner: "Dana Ortiz",
  pledged: true,
  pledged_at: "2026-10-16T10:00:00+00:00",
  facilitator_name: "Kitt Morgan",
  room: [{ name: "Sam Lee", team: "Sales Ops" }],
  skeptic: "Sam Lee",
  outsider: null,
  holds: [],
  schedule: { date: null, start: null, minutes: null, gap_reason: "", length_reason: "", n: 6, budget_minutes: 55 },
  practice: "" as const,
  confirmed_at: null,
  story_passed: 8,
  needed: [],
  open_holds: [],
  press_day: null,
  writing_seconds: 240,
};

/** An owner's pre-mortem as they read it: pledged, with no step after it saved. */
export const OWNED: PreMortem = {
  id: 42,
  name: "Usage-based pricing launch",
  decision: "Move all new and renewing accounts to usage-based pricing on Jan 15, 2027",
  success: "Usage-based pricing live, with churn at or below today's levels.",
  commitment_date: "2027-01-15",
  edition_date: "2027-04-01",
  status: "approved",
  committed_reason: "",
  pledged_at: "2026-10-16T15:00:00+00:00",
  created_at: "2026-10-16T09:00:00+00:00",
  progress: { room: null, roles: null, invite: null, schedule: null },
  press_day: null,
};

/** A printed press day's debrief, as the owner reads it. */
export const DEBRIEF: Debrief = {
  decision_name: "Usage-based pricing launch",
  commitment_date: "2027-01-15",
  press_date: "2026-12-03",
  owner_name: "Dana Ortiz",
  call: "modify",
  items: [
    { id: 7, rank: 1, title: "Date held over pilot evidence", fix: "Check on Dec 15", accepted: false, sign: "Pilot slips", owner_name: "dana ortiz", watch: false, raised_by: [{ id: 3, name: "Sam" }] },
    { id: 8, rank: 2, title: "Customers hit with bill shock", fix: "Invoice preview", accepted: false, sign: "Tickets", owner_name: "Marcus", watch: false, raised_by: [] },
    { id: 9, rank: 3, title: "Sales and pricing out of sync", fix: "We accept it", accepted: true, sign: "Lost deals", owner_name: "Sam", watch: false, raised_by: [] },
    { id: 10, rank: 4, title: "Metering accuracy", fix: "", accepted: false, sign: "Drift", owner_name: "", watch: true, raised_by: [] },
    { id: 11, rank: 5, title: "No rollback", fix: "", accepted: false, sign: "Outage", owner_name: "", watch: true, raised_by: [] },
  ],
  totals: {
    confidence: { before: "71", after: "52", scale: 100, of: 5, shift: -19 },
    said_everything: { average: "3.8", yes: null, of: 5, asked: 5 },
  },
  off_the_record: 4,
  shared: 14,
  contributors: 6,
  measures: { after_prompt: 6, new_voices: { raised: 5, of: 5 }, plan_changes: 2 },
  dates: { follow_ups: "2026-12-04", follow_up_edition: "2026-12-17", go_no_go: "2027-01-01", edition_day: "2027-04-01" },
  follow_ups: { sent_at: null, late: false, follow_up_edition: "2026-12-17" },
  check_ins: {
    follow_up: { saved_at: null, fixes: {} },
    gonogo: { saved_at: null, call: null, note: "", signs: {}, fixes: {} },
  },
  edition_day: { closed_at: null, signs: {}, unpredicted: [], summary: "", people: [] },
};

/** The routes an owner's page on the debrief loads from: Dana signed in, and the debrief. */
export function debriefRoutes(debrief: Debrief, routes: Record<string, Handler> = {}): Record<string, Handler> {
  return {
    "GET /api/auth/me/": () => Response.json({ username: "dana@example.com", name: "Dana Ortiz", facilitator: false }),
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/pre-mortems/42/debrief/": () => Response.json(debrief),
    ...routes,
  };
}
