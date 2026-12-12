import { fireEvent, render, screen, within } from "@testing-library/react";

import type {
  ConsolePiece,
  JoinedPhoneState,
  PhonePiece,
  Round,
  ScreenPiece,
  ScreenState,
} from "./api";
import { PressDayConsole } from "./Console";
import { Phone } from "./Phone";
import { SharedScreen } from "./SharedScreen";
import {
  consoleApi,
  phase,
  phoneApi,
  shown,
  stubApi,
  useFakePolling,
  visit,
  wait,
} from "./testApi";

const BEN = { id: 2, name: "Ben", owner: false };
const CY = { id: 3, name: "Cy", owner: false };
const ANA = { id: 1, name: "Ana", owner: true };
const DEE = { id: 4, name: "Dee", owner: false };

function round<Piece>(
  pieces: Piece[],
  changes: Partial<Round<Piece>> = {},
): Round<Piece> {
  return {
    order: [BEN, CY, ANA],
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

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

// The phone

const B1: PhonePiece = {
  id: 20,
  speaker: "Ben",
  speaker_id: 2,
  text: "We hired late",
};

function phoneOf(
  id: number,
  changes: Partial<JoinedPhoneState> = {},
): JoinedPhoneState {
  return {
    removed: false,
    id,
    joined_late: false,
    waiting: false,
    join_code: "ABC234",
    name: { 1: "Ana", 2: "Ben", 3: "Cy" }[id] ?? "Dee",
    rejoin_code: "K7M4QZ",
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    phase: phase("05"),
    seconds_left: null,
    phase_clock: null,
    prompt_at_seconds_left: 150,
    confidence_sealed: true,
    confidence_count: null,
    owner: id === 1,
    round: round<PhonePiece>([]),
    question: null,
    vote: null,
    correction: null,
    closing: null,
    notes: [],
    ...changes,
  };
}

const ANAS_NOTES = [
  { id: 10, text: "No budget", shared: false, already_said: null, since_prompt: false },
  { id: 11, text: "Nobody tested", shared: false, already_said: null, since_prompt: false },
];

function buttonNames(): string[] {
  return screen
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");
}

beforeEach(() => visit("/join/"));

test("the speaker's phone asks for one note, picked from a radio group, with one accent action", async () => {
  useFakePolling();
  const notes = [
    { id: 21, text: "We hired late", shared: false, already_said: null, since_prompt: false },
  ];
  const calls = phoneApi(phoneOf(2, { notes }), {
    "POST /api/phone/turn/": () =>
      phoneOf(2, { round: round([B1], { chosen: true, piece: 20, turn: 5 }) }),
  });
  render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByRole("heading", { name: "Your turn." }))).toBeInTheDocument();
  expect(screen.getByText("Share your most important piece that hasn't been said.")).toBeInTheDocument();
  const group = screen.getByRole("group", { name: "Your notes · pick one" });
  const share = screen.getByRole("button", { name: "Share this one" });
  // Nothing is picked for them: sharing can't be undone.
  expect(share).toBeDisabled();
  expect(
    screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary")),
  ).toEqual([share]);
  expect(screen.getByRole("button", { name: "Pass this turn" })).toHaveClass("ae-btn-secondary");
  fireEvent.click(within(group).getByRole("radio", { name: "1. We hired late" }));
  expect(share).toBeEnabled();
  fireEvent.click(share);
  await wait(0);

  expect(calls.find((c) => c.url === "/api/phone/turn/")?.body).toEqual({
    turn: 4,
    note: 21,
  });
  expect(
    await shown(() => screen.getByRole("heading", { name: "You shared" })),
  ).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Pass this turn" })).not.toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Turn order this pass" })).not.toBeInTheDocument();
});

test("a new turn for the same speaker starts with no note picked", async () => {
  useFakePolling();
  const notes = [
    { id: 21, text: "We hired late", shared: false, already_said: null, since_prompt: false },
    { id: 22, text: "Nobody owned it", shared: false, already_said: null, since_prompt: false },
  ];
  let state = phoneOf(3, { notes, round: round([], { speaker: { id: 3, name: "Cy" } }) });
  stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(state),
    "GET /api/phone/editions/": () => Response.json({ editions: [] }),
  });
  render(<Phone />);
  await wait(0);

  fireEvent.click(await shown(() => screen.getByRole("radio", { name: "1. We hired late" })));
  expect(screen.getByRole("button", { name: "Share this one" })).toBeEnabled();

  // Passed on from the console, with nobody else left: the turn comes straight back.
  state = phoneOf(3, { notes, round: round([], { speaker: { id: 3, name: "Cy" }, pass: 2, turn: 7 }) });
  await wait(5000);
  await shown(() => expect(screen.getByRole("button", { name: "Share this one" })).toBeDisabled());
  expect(screen.getByRole("radio", { name: "1. We hired late" })).not.toBeChecked();
});

test("the turn picker numbers notes in the order their author put them in 04", async () => {
  useFakePolling();
  // Written second, moved up to first in 04: the server sends the list in that order.
  const notes = [
    { id: 22, text: "Nobody owned it", shared: false, already_said: null, since_prompt: false },
    { id: 21, text: "We hired late", shared: false, already_said: null, since_prompt: false },
  ];
  const calls = phoneApi(phoneOf(2, { notes }), {
    "POST /api/phone/turn/": () =>
      phoneOf(2, { round: round([B1], { chosen: true, piece: 20, turn: 5 }) }),
  });
  render(<Phone />);
  await wait(0);

  const radios = await shown(() => screen.getAllByRole("radio"));
  expect(radios.map((r) => r.closest("label")?.textContent)).toEqual(["1. Nobody owned it", "2. We hired late"]);
  fireEvent.click(radios[0]!);
  fireEvent.click(screen.getByRole("button", { name: "Share this one" }));
  await wait(0);

  expect(calls.find((c) => c.url === "/api/phone/turn/")?.body).toEqual({ turn: 4, note: 22 });
});

test("the speaker can pass instead", async () => {
  useFakePolling();
  const notes = [
    { id: 21, text: "We hired late", shared: false, already_said: null, since_prompt: false },
  ];
  const calls = phoneApi(phoneOf(2, { notes }), {
    "POST /api/phone/turn/": () =>
      phoneOf(2, { round: round([], { chosen: true, turn: 5 }) }),
  });
  render(<Phone />);
  await wait(0);

  fireEvent.click(
    await shown(() => screen.getByRole("button", { name: "Pass this turn" })),
  );
  await wait(0);

  expect(calls.find((c) => c.url === "/api/phone/turn/")?.body).toEqual({
    turn: 4,
    pass: true,
  });
  expect(
    await shown(() => screen.getByRole("heading", { name: "You passed" })),
  ).toBeInTheDocument();
});

test("a phone waiting its turn has no share controls, and only already said and Undo as writes", async () => {
  useFakePolling();
  const notes = [
    ...ANAS_NOTES,
    { id: 12, text: "Late hires", shared: false, already_said: 20, since_prompt: false },
  ];
  phoneApi(
    phoneOf(1, { notes, round: round([B1], { chosen: true, piece: 20 }) }),
  );
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() => screen.getByRole("heading", { name: "You go last." })),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /^Share/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /^Pass/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(buttonNames()).toEqual([
    "Mark note 1 already said",
    "Mark note 2 already said",
    "Undo already said, note 3",
    "Join a different press day",
  ]);
});

test("the owner's phone says they go last, how many turns until theirs, and the rail with them marked you", async () => {
  useFakePolling();
  phoneApi(phoneOf(1, { notes: ANAS_NOTES, round: round([B1], { chosen: true, piece: 20 }) }));
  const { unmount } = render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByRole("heading", { name: "You go last." }))).toBeInTheDocument();
  expect(screen.getByText("2 turns until yours.")).toBeInTheDocument();
  expect(screen.getByText("We hired late")).toBeInTheDocument();
  expect(screen.queryByText("You go last")).not.toBeInTheDocument();
  expect(screen.queryByText(/^Now:/)).not.toBeInTheDocument();
  const rail = within(screen.getByRole("list", { name: "Turn order this pass" })).getAllByRole("listitem");
  expect(rail.map((li) => li.textContent)).toEqual(["BBennow", "CCynext", "AAnayou"]);
  unmount();

  phoneApi(phoneOf(1, { notes: ANAS_NOTES, round: round([], { speaker: { id: 3, name: "Cy" } }) }));
  const second = render(<Phone />);
  await wait(0);
  expect(await shown(() => screen.getByText("1 turn until yours."))).toBeInTheDocument();
  second.unmount();

  // With nothing left to share, only the title.
  const spent = ANAS_NOTES.map((n) => ({ ...n, already_said: 20 }));
  phoneApi(phoneOf(1, { notes: spent, round: round([B1]) }));
  render(<Phone />);
  await wait(0);
  expect(await shown(() => screen.getByRole("heading", { name: "You go last." }))).toBeInTheDocument();
  expect(screen.queryByText(/until yours/)).not.toBeInTheDocument();
});

test("a waiting phone shows the speaker's card with how many turns are left, and no order", async () => {
  useFakePolling();
  phoneApi(phoneOf(3, { round: round([B1], { chosen: true, piece: 20 }) }));
  const { unmount } = render(<Phone />);
  await wait(0);

  const card = await shown(() => screen.getByRole("region", { name: "Speaking: Ben" }));
  expect(within(card).getByText("On the record")).toBeInTheDocument();
  expect(within(card).getByRole("heading", { name: "Ben is speaking" })).toBeInTheDocument();
  expect(within(card).getByText("We hired late")).toBeInTheDocument();
  expect(within(card).getByText("Listen. Replies open after the round.")).toBeInTheDocument();
  expect(within(card).getByText("3 turns left")).toBeInTheDocument();
  expect(screen.queryByText(/go last/)).not.toBeInTheDocument();
  expect(screen.queryByText(/^Now:/)).not.toBeInTheDocument();
  expect(screen.queryByRole("list", { name: /Turn order/ })).not.toBeInTheDocument();
  unmount();

  phoneApi(phoneOf(3, { round: round([], { speaker: { id: 1, name: "Ana" } }) }));
  render(<Phone />);
  await wait(0);
  expect(await shown(() => screen.getByText("1 turn left"))).toBeInTheDocument();
});

test("a note is marked already said against someone else's piece, and undone", async () => {
  useFakePolling();
  const marked = [ANAS_NOTES[0]!, { ...ANAS_NOTES[1]!, already_said: 20 }];
  const own: PhonePiece = {
    id: 30,
    speaker: "Ana",
    speaker_id: 1,
    text: "No QA",
  };
  const state = phoneOf(1, {
    notes: ANAS_NOTES,
    round: round([B1, own], { chosen: true, piece: 20 }),
  });
  const calls = phoneApi(state, {
    "POST /api/phone/notes/11/already-said/": () => ({
      ...state,
      notes: marked,
    }),
    "DELETE /api/phone/notes/11/already-said/": () => state,
  });
  render(<Phone />);
  await wait(0);

  const picker = await shown(() => screen.getByLabelText(/Nobody tested/));
  expect(screen.getByText("Heard yours? Tap “Said”.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Mark note 2 already said" })).toHaveTextContent(/^Said$/);
  // Only others' pieces can be picked.
  const options = within(picker)
    .getAllByRole("option")
    .map((o) => o.textContent);
  expect(options).toEqual(["Said in which piece?", "Ben: We hired late"]);
  expect(
    await shown(() =>
      screen.getByRole("button", { name: "Mark note 2 already said" }),
    ),
  ).toBeDisabled();
  fireEvent.change(picker, { target: { value: "20" } });
  fireEvent.click(
    await shown(() =>
      screen.getByRole("button", { name: "Mark note 2 already said" }),
    ),
  );
  await wait(0);

  expect(calls.find((c) => c.method === "POST")?.body).toEqual({ piece: 20 });
  const list = await shown(() =>
    screen.getByRole("list", { name: "Already said" }),
  );
  expect(list).toHaveTextContent("Nobody tested · in Ben's piece");

  fireEvent.click(
    within(list).getByRole("button", { name: "Undo already said, note 2" }),
  );
  await wait(0);
  expect(
    calls.some(
      (c) =>
        c.method === "DELETE" && c.url === "/api/phone/notes/11/already-said/",
    ),
  ).toBe(true);
  expect(
    await shown(() => screen.getByLabelText(/Nobody tested/)),
  ).toBeInTheDocument();
});

test("a note can still be marked already said after everyone has passed", async () => {
  useFakePolling();
  const state = phoneOf(1, {
    notes: ANAS_NOTES,
    round: round([B1], { speaker: null, over: true }),
  });
  const calls = phoneApi(state, {
    "POST /api/phone/notes/11/already-said/": () => state,
  });
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByRole("heading", { name: "Everyone has passed" }),
    ),
  ).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: /Turn order/ })).not.toBeInTheDocument();
  expect(screen.queryByText(/until yours|turns? left/)).not.toBeInTheDocument();
  const picker = await shown(() => screen.getByLabelText(/Nobody tested/));
  fireEvent.change(picker, { target: { value: "20" } });
  fireEvent.click(
    await shown(() =>
      screen.getByRole("button", { name: "Mark note 2 already said" }),
    ),
  );
  await wait(0);

  expect(calls.find((c) => c.method === "POST")?.body).toEqual({ piece: 20 });
});

test("the phone says unshared notes are deleted throughout 05", async () => {
  useFakePolling();
  phoneApi(phoneOf(3, { round: round([], { speaker: null, over: true }) }));
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByRole("heading", { name: "Everyone has passed" }),
    ),
  ).toBeInTheDocument();
  expect(
    await shown(() =>
      screen.getByText(
        "Unshared notes are deleted after the sharing round. Only the count is kept.",
      ),
    ),
  ).toBeInTheDocument();
});

// The shared screen

function screenOf(changes: Partial<Round<ScreenPiece>> = {}): ScreenState {
  const pieces: ScreenPiece[] = [
    { id: 19, speaker: "Cy", text: "No QA", also_said: 0 },
    { id: 20, speaker: "Ben", text: "We hired late", also_said: 2 },
  ];
  return {
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    join_code: "ABC234",
    phase: phase("05"),
    seconds_left: null,
    phase_clock: null,
    writing_seconds: 300,
    prompt_at_seconds_left: 150,
    notes_so_far: null,
    here: 3,
    round: round(pieces, { chosen: true, piece: 20, ...changes }),
    board: null,
    vote: null,
    correction: null,
    closing: null,
  };
}

test("the screen shows the speaker now on the record, who is up next, and the pieces so far with +n", async () => {
  useFakePolling();
  stubApi({ "GET /api/screen/tok/": () => Response.json(screenOf()) });
  render(<SharedScreen token="tok" />);
  await wait(0);

  const card = await shown(() => screen.getByRole("region", { name: "Speaking: Ben" }));
  expect(within(card).getByText("Now on the record")).toBeInTheDocument();
  expect(within(card).getByText("B")).toHaveClass("ae-monogram");
  expect(within(card).getByRole("heading", { name: "Ben" }).closest(".ae-turncard")).toHaveTextContent("We hired late");
  expect(screen.getByText("No replies yet")).toHaveClass("ae-chip-status");
  const next = within(screen.getByRole("list", { name: "Up next" })).getAllByRole("listitem");
  expect(next.map((li) => li.textContent)).toEqual(["Cy", "Ana · owner, always last"]);
  expect(screen.queryByRole("list", { name: /Turn order/ })).not.toBeInTheDocument();
  expect(screen.getByText("The pieces so far · 2")).toBeInTheDocument();
  expect(screen.getByText("+n = others had it too")).toBeInTheDocument();
  const record = within(screen.getByRole("list", { name: "On the record" })).getAllByRole("listitem");
  expect(record.map((li) => li.textContent)).toEqual(["Cy: No QA", "Ben: We hired late+2"]);
  expect(screen.queryByText(/Also said by/)).not.toBeInTheDocument();
});

test("the screen shows no Up next once the speaker is last in the pass, and no chip once the round is over", async () => {
  useFakePolling();
  const states = [screenOf({ speaker: { id: 1, name: "Ana" } })];
  stubApi({ "GET /api/screen/tok/": () => Response.json(states[0]) });
  const { unmount } = render(<SharedScreen token="tok" />);
  await wait(0);

  expect(await shown(() => screen.getByRole("region", { name: "Speaking: Ana" }))).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Up next" })).not.toBeInTheDocument();
  expect(screen.getByText("No replies yet")).toBeInTheDocument();
  unmount();

  stubApi({ "GET /api/screen/tok/": () => Response.json(screenOf({ speaker: null, over: true })) });
  render(<SharedScreen token="tok" />);
  await wait(0);
  expect(await shown(() => screen.getByRole("heading", { name: "Everyone has passed" }))).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Up next" })).not.toBeInTheDocument();
  expect(screen.queryByText("No replies yet")).not.toBeInTheDocument();
});

// The console

const CONSOLE_B1: ConsolePiece = {
  id: 20,
  speaker: "Ben",
  text: "We hired late",
  also_said: [{ name: "Ana", text: "Late hires" }],
};

const PERSON = {
  email: "someone@example.com",
  joined_late: false, removed: false,
  late_acknowledged: false,
  locked: false,
  notes: 0,
  notes_written: 0, notes_since_prompt: null,
  confidence_sealed: true,
};

test("once the speaker has chosen, the console's Next speaker is the accent action and Pass is gone", async () => {
  useFakePolling();
  const sharing = round([CONSOLE_B1], { chosen: true, piece: 20 });
  const { calls } = consoleApi(
    { phase: phase("05"), round: sharing },
    {
      "POST /api/press-days/7/turn/next/": () => ({
        round: { ...sharing, speaker: ANA, chosen: false, turn: 7 },
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  const card = await shown(() => screen.getByRole("region", { name: "Speaking: Ben" }));
  expect(within(card).getByText("B")).toHaveClass("ae-monogram");
  const next = await shown(() =>
    screen.getByRole("button", { name: "Next speaker" }),
  );
  expect(next).toHaveClass("ae-btn-primary");
  expect(next).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Pass" })).not.toBeInTheDocument();
  expect(
    screen
      .getAllByRole("button")
      .filter((b) => b.classList.contains("ae-btn-primary")),
  ).toEqual([next]);

  fireEvent.click(next);
  await wait(0);
  expect(
    calls.find((c) => c.url === "/api/press-days/7/turn/next/")?.body,
  ).toEqual({ turn: 4 });
  expect(
    await shown(() => screen.getByRole("region", { name: "Speaking: Ana" })),
  ).toBeInTheDocument();
});

test("before the speaker chooses, the console's Pass moves on and Next speaker waits", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    { phase: phase("05"), round: round([]) },
    {
      "POST /api/press-days/7/turn/next/": () => ({
        round: round([], { speaker: { id: 3, name: "Cy" }, turn: 5 }),
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  const pass = await shown(() => screen.getByRole("button", { name: "Pass" }));
  expect(pass).toHaveClass("ae-btn-secondary");
  expect(screen.getByRole("button", { name: "Next speaker" })).toBeDisabled();
  fireEvent.click(pass);
  await wait(0);

  expect(calls.find((c) => c.url === "/api/press-days/7/turn/next/")?.body).toEqual({ turn: 4 });
  expect(await shown(() => screen.getByRole("region", { name: "Speaking: Cy" }))).toBeInTheDocument();
});

test("the console's rail marks done, now, next and the owner last, and everyone done once the round is over", async () => {
  useFakePolling();
  const rail = () =>
    within(screen.getByRole("list", { name: "Turn order this pass" }))
      .getAllByRole("listitem")
      .map((li) => li.textContent);
  const { server } = consoleApi({ phase: phase("05"), round: round([], { order: [BEN, CY, DEE, ANA] }) });
  render(<PressDayConsole id={7} />);
  await wait(0);

  await shown(() => screen.getByRole("list", { name: "Turn order this pass" }));
  expect(rail()).toEqual(["BBennow", "CCynext", "DDee", "AAnalast"]);
  const items = () => within(screen.getByRole("list", { name: "Turn order this pass" })).getAllByRole("listitem");
  expect(items().map((li) => li.getAttribute("aria-current"))).toEqual(["step", null, null, null]);

  server.state = { ...server.state, round: round([], { order: [BEN, CY, DEE, ANA], speaker: { id: 3, name: "Cy" } }) };
  await shown(() => expect(rail()).toEqual(["BBendone", "CCynow", "DDeenext", "AAnalast"]));

  server.state = { ...server.state, round: round([], { order: [BEN, CY, DEE, ANA], speaker: null, over: true }) };
  await shown(() => expect(rail()).toEqual(["BBendone", "CCydone", "DDeedone", "AAnadone"]));
  expect(items().map((li) => li.getAttribute("aria-current"))).toEqual([null, null, null, null]);
});

test("the console's record is newest first, with +n on a piece others also said", async () => {
  useFakePolling();
  const older: ConsolePiece = { id: 19, speaker: "Cy", text: "No QA", also_said: [] };
  consoleApi({ phase: phase("05"), round: round([older, CONSOLE_B1], { chosen: true, piece: 20 }) });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(await shown(() => screen.getByText("Newest first · “+n” = others had it too"))).toBeInTheDocument();
  const pieces = [...screen.getByRole("list", { name: "On the record" }).children];
  expect(pieces.map((li) => li.querySelector(".ae-piece-text")?.textContent)).toEqual([
    "Ben: We hired late",
    "Cy: No QA",
  ]);
  expect(pieces[0]).toHaveTextContent("+1");
  expect(pieces[0]).toHaveTextContent("Ana: Late hires");
  expect(pieces[1]).not.toHaveTextContent("+");
});

test("once a pass shares nothing the console says everyone has passed and can advance", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("05"),
    round: round([CONSOLE_B1], { speaker: null, over: true }),
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(
    await shown(() => screen.getByText("Everyone has passed")),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Next speaker" }),
  ).not.toBeInTheDocument();
  expect(
    await shown(() => screen.getByRole("button", { name: "Put it together" })),
  ).toBeEnabled();
  expect(screen.getByText("Next · 06b Putting it together")).toBeInTheDocument();
  expect(screen.queryByText(/^Advance to/)).not.toBeInTheDocument();
});

test("while the round runs, Put it together waits with its hint", async () => {
  useFakePolling();
  consoleApi({ phase: phase("05"), round: round([]) });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(await shown(() => screen.getByRole("button", { name: "Put it together" }))).toBeDisabled();
  expect(screen.getByText("The sharing round isn't over")).toBeInTheDocument();
});

const REPLY_LOG = "Logs the time and whose turn it was, never what was said.";

const ROOM = [
  { id: 1, name: "Ana", owner: true, ...PERSON },
  { id: 2, name: "Ben", owner: false, ...PERSON },
  { id: 3, name: "Cy", owner: false, ...PERSON },
];

test("Owner replied puts an L2 Note in the banner, cueing the owner and naming who is next, and Cue acknowledges it", async () => {
  useFakePolling();
  const reply = {
    id: 5,
    speaker: "Ben",
    at: "2027-04-01T10:03:00+00:00",
    acknowledged: false,
  };
  const { calls } = consoleApi(
    { phase: phase("05"), round: round([]), contributors: ROOM },
    {
      "POST /api/press-days/7/owner-replied/": () => ({
        owner_replies: [reply],
      }),
      "POST /api/press-days/7/owner-replied/5/acknowledge/": () => ({
        owner_replies: [{ ...reply, acknowledged: true }],
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.queryByRole("region", { name: "Live checks" })).not.toBeInTheDocument();

  fireEvent.click(
    await shown(() => screen.getByRole("button", { name: "Owner replied" })),
  );
  await wait(0);
  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(within(banner).getByText("Note")).toHaveClass("ae-chip-note");
  expect(within(banner).getByText("L2")).toBeInTheDocument();
  expect(
    within(banner).getByText("Ana is responding to Ben's reason"),
  ).toBeInTheDocument();
  expect(
    within(banner).getByText(
      "Cue: “Ana, hold that until the round ends.” Next up, Cy.",
    ),
  ).toBeInTheDocument();
  expect(within(banner).getByText(REPLY_LOG)).toBeInTheDocument();

  const cue = within(banner).getByRole("button", { name: "Cue Ana" });
  expect(cue).toHaveClass("ae-btn-solid");
  fireEvent.click(cue);
  await wait(0);
  expect(
    calls.some(
      (c) =>
        c.method === "POST" &&
        c.url === "/api/press-days/7/owner-replied/5/acknowledge/",
    ),
  ).toBe(true);
  expect(
    screen.queryByRole("region", { name: "Live checks" }),
  ).not.toBeInTheDocument();
});

test("with only the owner left to speak, the cue names nobody next", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("05"),
    round: round([], { speaker: { id: 3, name: "Cy" } }),
    contributors: ROOM,
    owner_replies: [
      { id: 5, speaker: "Cy", at: "2027-04-01T10:03:00+00:00", acknowledged: false },
    ],
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByText("Cue: “Ana, hold that until the round ends.”"),
    ),
  ).toBeInTheDocument();
});

test("an owner reply between turns says so, and with no owner the cue stands in for the name", async () => {
  useFakePolling();
  const reply = {
    id: 5,
    speaker: null,
    at: "2027-04-01T10:03:00+00:00",
    acknowledged: false,
  };
  consoleApi({
    phase: phase("05"),
    round: round([], { speaker: null, over: true }),
    owner_replies: [reply],
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(
    await shown(() => screen.getByText("The owner replied between turns")),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Cue the owner" }),
  ).toBeInTheDocument();
});

test("until an owner is marked the console shows a Needed and can't leave 04", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    {
      phase: phase("04"),
      seconds_left: 0,
      contributors: [{ id: 1, name: "Ana", owner: false, ...PERSON }],
    },
    {
      "POST /api/press-days/7/owner/": () => ({
        contributors: [{ id: 1, name: "Ana", owner: true, ...PERSON }],
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(await shown(() => screen.getByText("Needed"))).toHaveClass(
    "ae-chip-needed",
  );
  expect(
    await shown(() => screen.getByText(/Mark the owner$/)),
  ).toBeInTheDocument();
  expect(
    await shown(() =>
      screen.getByRole("button", { name: "Go on the record" }),
    ),
  ).toBeDisabled();

  fireEvent.click(
    await shown(() =>
      screen.getByRole("button", { name: "Mark Ana as the owner" }),
    ),
  );
  await wait(0);
  expect(calls.find((c) => c.url === "/api/press-days/7/owner/")?.body).toEqual(
    { contributor: 1 },
  );
  expect(
    await shown(() =>
      screen.getByRole("button", { name: "Go on the record" }),
    ),
  ).toBeEnabled();
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
  expect(await shown(() => screen.getByText("· Owner"))).toBeInTheDocument();
});

test("from 05 the owner can't be changed from the console", async () => {
  useFakePolling();
  const contributors = [
    { id: 1, name: "Ana", owner: true, ...PERSON },
    { id: 2, name: "Ben", owner: false, ...PERSON },
  ];
  consoleApi({ phase: phase("05"), round: round([]), contributors });
  render(<PressDayConsole id={7} />);
  await wait(0);

  await shown(() => screen.getByRole("region", { name: "Speaking: Ben" }));
  expect(
    screen.queryByRole("button", { name: /as the owner/ }),
  ).not.toBeInTheDocument();
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
});

test("a phase over its budget is an L3 Note that can't move on while the round runs", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("05"),
    round: round([]),
    over_time: { phase: phase("05"), minutes: 2 },
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(within(banner).getByText("Note")).toHaveClass("ae-chip-note");
  expect(within(banner).getByText("L3")).toBeInTheDocument();
  expect(
    within(banner).getByText("On the record is 2 minutes over"),
  ).toBeInTheDocument();
  expect(
    within(banner).getByText("The sharing round isn't over"),
  ).toBeInTheDocument();
  expect(within(banner).queryByRole("button")).not.toBeInTheDocument();
});

test("once the round is over, L3's Move on advances as Advance does", async () => {
  useFakePolling();
  const { calls } = consoleApi(
    {
      phase: phase("05"),
      round: round([], { speaker: null, over: true }),
      over_time: { phase: phase("05"), minutes: 1 },
    },
    {
      "POST /api/press-days/7/advance/": () => ({
        phase: phase("06b"),
        over_time: null,
      }),
    },
  );
  render(<PressDayConsole id={7} />);
  await wait(0);

  const banner = await shown(() =>
    screen.getByRole("region", { name: "Live checks" }),
  );
  expect(
    within(banner).getByText("On the record is 1 minute over"),
  ).toBeInTheDocument();
  const moveOn = within(banner).getByRole("button", { name: "Move on" });
  expect(moveOn).toHaveClass("ae-btn-solid");
  fireEvent.click(moveOn);
  await wait(0);

  expect(
    calls.find((c) => c.url === "/api/press-days/7/advance/")?.body,
  ).toEqual({ phase: "05" });
});

// The rules, said where they apply

const LISTEN = "Listen. Replies open after the round.";
const OWNER_HEARS = "Hear it, don't answer it.";
const OWNER_LATER = "Replies open after the round. Your pieces count the same.";

test("while someone else speaks, a contributor's phone says to listen, and the owner's says to hear it", async () => {
  useFakePolling();
  phoneApi(phoneOf(3));
  const { unmount } = render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByText(LISTEN))).toBeInTheDocument();
  expect(screen.queryByText(OWNER_HEARS)).not.toBeInTheDocument();
  unmount();

  phoneApi(phoneOf(1, { notes: ANAS_NOTES }));
  render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByText(OWNER_HEARS))).toBeInTheDocument();
  expect(screen.getByText(OWNER_LATER)).toBeInTheDocument();
  expect(screen.queryByText(LISTEN)).not.toBeInTheDocument();
});

test("the speaker's phone and every phone once the round is over say nothing about replies", async () => {
  useFakePolling();
  phoneApi(phoneOf(2, { notes: [{ id: 30, text: "We hired late", shared: false, already_said: null, since_prompt: false }] }));
  const { unmount } = render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByRole("button", { name: "Pass this turn" }))).toBeInTheDocument();
  expect(screen.queryByText(/Replies open after the round/)).not.toBeInTheDocument();
  unmount();

  phoneApi(phoneOf(1, { notes: ANAS_NOTES, round: round([B1], { speaker: null, over: true }) }));
  render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByRole("heading", { name: "Everyone has passed" }))).toBeInTheDocument();
  expect(screen.queryByText(/Replies open after the round/)).not.toBeInTheDocument();
  expect(screen.queryByText(OWNER_HEARS)).not.toBeInTheDocument();
});

test("in 05 the console says there are no replies until the round ends, the owner included", async () => {
  useFakePolling();
  consoleApi({ phase: phase("05"), round: round([CONSOLE_B1], { chosen: true, piece: 20 }) });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByText("No replies or rebuttals until the round ends, including from the owner."),
    ),
  ).toBeInTheDocument();
});
