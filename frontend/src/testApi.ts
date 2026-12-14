import { act } from "@testing-library/react";

import type { ConsoleState, JoinedPhoneState, PastEdition, Phase, PhoneState, Round, ScreenState } from "./api";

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

/** A console contributor's fields other than id, name and owner. */
export const PERSON = {
  email: "someone@example.com",
  joined_late: false, removed: false,
  late_acknowledged: false,
  locked: false,
  notes: 0,
  notes_written: 0, notes_since_prompt: null,
  confidence_sealed: true,
};

export const CONSOLE_ANA = { id: 1, name: "Ana", email: "ana@example.com", joined_late: false, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: true };

export const CONSOLE_BEN = { id: 2, name: "Ben", email: "ben@example.com", joined_late: true, removed: false, late_acknowledged: false, locked: false, owner: false, notes: 0, notes_written: 0, notes_since_prompt: null, confidence_sealed: null };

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
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  phase: phase("02"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: false,
  confidence_count: null,
  owner: false,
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
  phase: phase("02"),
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
