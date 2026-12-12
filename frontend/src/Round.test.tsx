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
  { id: 10, text: "No budget", shared: false, already_said: null },
  { id: 11, text: "Nobody tested", shared: false, already_said: null },
];

function buttonNames(): string[] {
  return screen
    .getAllByRole("button")
    .map((b) => b.getAttribute("aria-label") ?? b.textContent ?? "");
}

beforeEach(() => visit("/join/"));

test("only the speaker's phone shows its notes to share and Pass", async () => {
  useFakePolling();
  const notes = [
    { id: 21, text: "We hired late", shared: false, already_said: null },
  ];
  const calls = phoneApi(phoneOf(2, { notes }), {
    "POST /api/phone/turn/": () =>
      phoneOf(2, { round: round([B1], { chosen: true, piece: 20, turn: 5 }) }),
  });
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByRole("heading", {
        name: "Your turn: pick one note to share",
      }),
    ),
  ).toBeInTheDocument();
  fireEvent.click(
    await shown(() => screen.getByRole("button", { name: "Share note 1" })),
  );
  await wait(0);

  expect(calls.find((c) => c.url === "/api/phone/turn/")?.body).toEqual({
    turn: 4,
    note: 21,
  });
  expect(
    await shown(() => screen.getByRole("heading", { name: "You shared" })),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Pass" }),
  ).not.toBeInTheDocument();
});

test("the speaker can pass instead", async () => {
  useFakePolling();
  const notes = [
    { id: 21, text: "We hired late", shared: false, already_said: null },
  ];
  const calls = phoneApi(phoneOf(2, { notes }), {
    "POST /api/phone/turn/": () =>
      phoneOf(2, { round: round([], { chosen: true, turn: 5 }) }),
  });
  render(<Phone />);
  await wait(0);

  fireEvent.click(
    await shown(() => screen.getByRole("button", { name: "Pass" })),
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
    { id: 12, text: "Late hires", shared: false, already_said: 20 },
  ];
  phoneApi(
    phoneOf(1, { notes, round: round([B1], { chosen: true, piece: 20 }) }),
  );
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() => screen.getByRole("heading", { name: "Now: Ben" })),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: /^Share/ }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Pass" }),
  ).not.toBeInTheDocument();
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(buttonNames()).toEqual([
    "Mark note 1 already said",
    "Mark note 2 already said",
    "Undo already said, note 3",
    "Join a different press day",
  ]);
});

test("the owner's phone shows the order and that they go last", async () => {
  useFakePolling();
  phoneApi(phoneOf(1, { notes: ANAS_NOTES }));
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() => screen.getByText("You go last")),
  ).toBeInTheDocument();
  const order = within(
    await shown(() => screen.getByRole("list", { name: "Turn order" })),
  ).getAllByRole("listitem");
  expect(order.map((li) => li.textContent)).toEqual([
    "Ben",
    "Cy",
    "You · Owner",
  ]);
});

test("someone else's phone doesn't say they go last", async () => {
  useFakePolling();
  phoneApi(phoneOf(3));
  render(<Phone />);
  await wait(0);

  expect(
    await shown(() => screen.getByRole("heading", { name: "Now: Ben" })),
  ).toBeInTheDocument();
  expect(screen.queryByText("You go last")).not.toBeInTheDocument();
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

test("the screen shows the speaker, their piece, the order with the owner last, and the pieces so far", async () => {
  useFakePolling();
  const pieces: ScreenPiece[] = [
    { id: 19, speaker: "Cy", text: "No QA", also_said: 0 },
    { id: 20, speaker: "Ben", text: "We hired late", also_said: 2 },
  ];
  const state: ScreenState = {
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    join_code: "ABC234",
    phase: phase("05"),
    seconds_left: null,
    phase_clock: null,
    writing_seconds: 300,
    here: 3,
    round: round(pieces, { chosen: true, piece: 20 }),
    board: null,
    vote: null,
    correction: null,
    closing: null,
  };
  stubApi({ "GET /api/screen/tok/": () => Response.json(state) });
  render(<SharedScreen token="tok" />);
  await wait(0);

  const speaker = await shown(() =>
    screen.getByRole("heading", { name: "Ben" }),
  );
  expect(speaker.nextElementSibling).toHaveTextContent("We hired late");
  const order = within(
    await shown(() => screen.getByRole("list", { name: "Turn order" })),
  ).getAllByRole("listitem");
  expect(order.map((li) => li.textContent)).toEqual([
    "Ben",
    "Cy",
    "Ana · Owner",
  ]);
  const record = within(
    await shown(() => screen.getByRole("list", { name: "On the record" })),
  ).getAllByRole("listitem");
  expect(record.map((li) => li.textContent)).toEqual([
    "Cy: No QA",
    "Ben: We hired lateAlso said by 2",
  ]);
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
  notes_written: 0,
  confidence_sealed: true,
};

test("the console shows the speaker's piece with Next speaker as the accent action", async () => {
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

  expect(
    await shown(() => screen.getByRole("region", { name: "Speaking: Ben" })),
  ).toBeInTheDocument();
  const next = await shown(() =>
    screen.getByRole("button", { name: "Next speaker" }),
  );
  expect(next).toHaveClass("ae-btn-primary");
  expect(
    await shown(() =>
      screen.getByRole("button", {
        name: "Advance to 06b Putting it together",
      }),
    ),
  ).toBeDisabled();
  expect(
    screen
      .getAllByRole("button")
      .filter((b) => b.classList.contains("ae-btn-primary")),
  ).toEqual([next]);
  const record = await shown(() =>
    screen.getByRole("list", { name: "On the record" }),
  );
  expect(record).toHaveTextContent("Ben: We hired late");
  expect(record).toHaveTextContent("Ana: Late hires");

  fireEvent.click(next);
  await wait(0);
  expect(
    calls.find((c) => c.url === "/api/press-days/7/turn/next/")?.body,
  ).toEqual({ turn: 4 });
  expect(
    await shown(() => screen.getByRole("region", { name: "Speaking: Ana" })),
  ).toBeInTheDocument();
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
    await shown(() =>
      screen.getByRole("button", {
        name: "Advance to 06b Putting it together",
      }),
    ),
  ).toBeEnabled();
});

test("Owner replied logs an L2 Note with the speaker, which the facilitator acknowledges", async () => {
  useFakePolling();
  const reply = {
    id: 5,
    speaker: "Ben",
    at: "2027-04-01T10:03:00+00:00",
    acknowledged: false,
  };
  const { calls } = consoleApi(
    { phase: phase("05"), round: round([]) },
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

  fireEvent.click(
    await shown(() => screen.getByRole("button", { name: "Owner replied" })),
  );
  await wait(0);
  expect(
    calls.some(
      (c) =>
        c.method === "POST" && c.url === "/api/press-days/7/owner-replied/",
    ),
  ).toBe(true);
  expect(
    await shown(() => screen.getByText(/L2 · Owner replied during Ben's turn/)),
  ).toBeInTheDocument();
  expect(await shown(() => screen.getByText("Note"))).toHaveClass("ae-chip-note");

  fireEvent.click(
    await shown(() =>
      screen.getByRole("button", { name: /Acknowledge owner reply/ }),
    ),
  );
  await wait(0);
  expect(await shown(() => screen.getByText("Ack'd"))).toHaveClass("ae-chip-acked");
});

test("an owner reply between turns says so", async () => {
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
    await shown(() => screen.getByText(/L2 · Owner replied between turns/)),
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
      screen.getByRole("button", { name: "Advance to 05 On the record" }),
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
      screen.getByRole("button", { name: "Advance to 05 On the record" }),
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

test("a phase over its budget is an L3 Note", async () => {
  useFakePolling();
  consoleApi({
    phase: phase("05"),
    round: round([]),
    over_time: { phase: phase("05"), minutes: 2 },
  });
  render(<PressDayConsole id={7} />);
  await wait(0);

  expect(
    await shown(() =>
      screen.getByText(/L3 · Over time: On the record \+2 min/),
    ),
  ).toBeInTheDocument();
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
  phoneApi(phoneOf(2, { notes: [{ id: 30, text: "We hired late", shared: false, already_said: null }] }));
  const { unmount } = render(<Phone />);
  await wait(0);

  expect(await shown(() => screen.getByRole("button", { name: "Pass" }))).toBeInTheDocument();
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
