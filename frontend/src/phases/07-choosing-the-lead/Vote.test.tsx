import { fireEvent, render, screen, within } from "@testing-library/react";

import type { ConsoleVote, JoinedPhoneState, PhoneVote, ScreenState, Vote } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import { blocked, consoleApi, phase, phoneApi, sent, shown, stubApi, useFakePolling, visit } from "../../testApi";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const ITEMS = [
  { id: 1, title: "We hired late" },
  { id: 2, title: "Nobody tested" },
  { id: 3, title: "No budget" },
];

const OPEN: Vote = { due: 3, in: 0, of: 3, revealed: false, results: null, top: null };

/** Revealed: We hired late 5, Nobody tested 3, No budget 1, the lead settled. */
const REVEALED: Vote = {
  ...OPEN,
  in: 3,
  revealed: true,
  results: [
    { id: 1, title: "We hired late", votes: 5, tied: false },
    { id: 2, title: "Nobody tested", votes: 3, tied: false },
    { id: 3, title: "No budget", votes: 1, tied: false },
  ],
  top: [1, 2, 3],
};

/** Revealed with We hired late and Nobody tested tied at first. */
const TIED: ConsoleVote = {
  ...REVEALED,
  voted: ["Ana", "Ben", "Cy"],
  results: [
    { id: 1, title: "We hired late", votes: 4, tied: true },
    { id: 2, title: "Nobody tested", votes: 4, tied: true },
    { id: 3, title: "No budget", votes: 1, tied: false },
  ],
  top: null,
  places: [[1, 2], [1, 2], [3]],
};

// The phone

const PHONE_VOTE: PhoneVote = { ...OPEN, items: ITEMS, mine: null };

const BENS_PHONE: JoinedPhoneState = {
  removed: false,
  id: 2,
  joined_late: false,
  waiting: false,
  join_code: "ABC234",
  name: "Ben",
  rejoin_code: "K7M4QZ",
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  success: "",
  phase: phase("07"),
  seconds_left: null,
  phase_clock: null,
  prompt_at_seconds_left: 150,
  confidence_sealed: true,
  confidence_count: null,
  owner: false,
  round: null,
  question: null,
  vote: PHONE_VOTE,
  correction: null,
  closing: null,
  notes: [],
};

function onPhone(vote: Partial<PhoneVote>): JoinedPhoneState {
  return { ...BENS_PHONE, vote: { ...PHONE_VOTE, ...vote } };
}

beforeEach(() => visit("/join/"));

const VOTES_PRIVATE = "Your votes are private. Totals show once everyone's in.";

const add = (title: string) => fireEvent.click(screen.getByRole("button", { name: `Add a vote to ${title}` }));
const take = (title: string) => fireEvent.click(screen.getByRole("button", { name: `Take a vote from ${title}` }));
const plus = (title: string) => screen.getByRole("button", { name: `Add a vote to ${title}` });

test("the vote counter allows three votes, at most two on one item, and sends only the items voted for", async () => {
  useFakePolling();
  const calls = phoneApi(BENS_PHONE, {
    "POST /api/phone/votes/": () => onPhone({ in: 1, mine: [{ item: 1, votes: 2 }, { item: 3, votes: 1 }] }),
  });
  render(<Phone />);

  await shown(() => screen.getByRole("heading", { name: "Choose the lead" }));
  const send = screen.getByRole("button", { name: "Send votes" });
  expect(send).toBeDisabled();
  expect(screen.getByText(VOTES_PRIVATE)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Take a vote from We hired late" })).toBeDisabled();

  add("We hired late");
  add("We hired late");
  expect(plus("We hired late")).toBeDisabled();
  expect(screen.getByLabelText("Votes on We hired late")).toHaveTextContent("2");
  expect(screen.getByRole("status")).toHaveTextContent("1 vote left");
  expect(send).toBeDisabled();

  add("Nobody tested");
  expect(screen.getByRole("status")).toHaveTextContent("0 votes left");
  expect(plus("No budget")).toBeDisabled();
  take("Nobody tested");
  add("No budget");
  expect(send).toBeEnabled();

  fireEvent.click(send);
  expect(await shown(() => screen.getByRole("heading", { name: "Your votes are in" }))).toBeInTheDocument();
  expect(sent(calls, "/api/phone/votes/")).toEqual([{ votes: { 1: 2, 3: 1 } }]);
});

test("a one-item board takes two votes", async () => {
  useFakePolling();
  phoneApi(onPhone({ due: 2, items: [ITEMS[0]!] }));
  render(<Phone />);

  await shown(() => screen.getByRole("heading", { name: "Choose the lead" }));
  add("We hired late");
  add("We hired late");
  expect(screen.getByRole("button", { name: "Send votes" })).toBeEnabled();
});

test("a submitted phone shows its own votes and waits for the results", async () => {
  useFakePolling();
  phoneApi(onPhone({ in: 2, mine: [{ item: 1, votes: 2 }, { item: 3, votes: 1 }] }));
  render(<Phone />);

  const mine = await shown(() => screen.getByRole("list", { name: "Your votes" }));
  expect(within(mine).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "We hired late2 votes",
    "No budget1 vote",
  ]);
  expect(screen.queryByRole("button", { name: "Send votes" })).not.toBeInTheDocument();
  expect(screen.getByText("Results after everyone has voted")).toBeInTheDocument();
  expect(screen.getByText(VOTES_PRIVATE)).toBeInTheDocument();
});

test("a refused ballot stays on the phone with the reason", async () => {
  useFakePolling();
  stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/phone/": () => Response.json(BENS_PHONE),
    "POST /api/phone/votes/": () => Response.json({ error: "The votes have been revealed." }, { status: 409 }),
  });
  render(<Phone />);

  await shown(() => screen.getByRole("heading", { name: "Choose the lead" }));
  add("We hired late");
  add("Nobody tested");
  add("No budget");
  fireEvent.click(screen.getByRole("button", { name: "Send votes" }));

  expect(await shown(() => screen.getByRole("alert"))).toHaveTextContent("The votes have been revealed.");
  expect(screen.getByLabelText("Votes on No budget")).toHaveTextContent("1");
});

test("a phone on an empty board says there's nothing to vote on", async () => {
  useFakePolling();
  phoneApi(onPhone({ due: 0, of: 0, items: [] }));
  render(<Phone />);

  expect(await shown(() => screen.getByText("There's nothing to vote on."))).toBeInTheDocument();
});

test("after the reveal the phone shows the results", async () => {
  useFakePolling();
  phoneApi(onPhone({ ...REVEALED, mine: null }));
  render(<Phone />);

  const results = await shown(() => screen.getByRole("list", { name: "Results" }));
  expect(results).not.toHaveClass("ae-votes-lg");
  expect(within(results).getByLabelText("We hired late: 5 votes")).toHaveTextContent("Lead story");
  expect(screen.queryByText(VOTES_PRIVATE)).not.toBeInTheDocument();
});

// The console

const TALLIES_HIDDEN = "Tallies stay hidden from everyone, you included, until everyone has voted.";

function voting(vote: Partial<ConsoleVote>) {
  return { phase: phase("07"), vote: { ...OPEN, voted: [], ...vote } };
}

test("before the reveal the console shows who has voted and how many, never what", async () => {
  useFakePolling();
  consoleApi({ ...voting({ in: 2, voted: ["Ana", "Ben"] }), advance: blocked("Reveal the votes first") });
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Votes in: 2 of 3"))).toBeInTheDocument();
  const voted = screen.getByRole("list", { name: "Voted" });
  expect(within(voted).getAllByRole("listitem").map((li) => li.textContent)).toEqual(["Ana", "Ben"]);
  expect(screen.queryByRole("list", { name: "Results" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reveal the votes" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Advance to 08 The correction" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Advance to 08 The correction" })).toHaveClass("ae-btn-secondary");
  expect(screen.getByText("Reveal the votes first")).toBeInTheDocument();
  expect(screen.getByText(TALLIES_HIDDEN)).toBeInTheDocument();
});

test("once everyone has voted the console reveals the results", async () => {
  useFakePolling();
  const { calls } = consoleApi(voting({ in: 3, voted: ["Ana", "Ben", "Cy"] }), {
    "POST /api/press-days/7/reveal/": () => ({ vote: { ...REVEALED, voted: ["Ana", "Ben", "Cy"] } }),
  });
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Reveal the votes" })));

  const results = await shown(() => screen.getByRole("list", { name: "Results" }));
  expect(within(results).getByLabelText("We hired late: 5 votes")).toHaveTextContent("Lead story");
  expect(sent(calls, "/api/press-days/7/reveal/")).toHaveLength(1);
  expect(screen.queryByText(TALLIES_HIDDEN)).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 08 The correction" })).toBeEnabled();
});

test("on an empty board the console says there's nothing to vote on and can reveal at once", async () => {
  useFakePolling();
  consoleApi(voting({ due: 0, of: 0 }));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing to vote on"))).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Reveal the votes" })).toBeEnabled();
});

test("the tie-break picker sends the top items in order, the lead first", async () => {
  useFakePolling();
  const { calls } = consoleApi({ ...voting(TIED), advance: blocked("Break the tie first") }, {
    "POST /api/press-days/7/tie-break/": () => ({
      vote: {
        ...TIED,
        results: [
          { id: 2, title: "Nobody tested", votes: 4, tied: false },
          { id: 1, title: "We hired late", votes: 4, tied: false },
          { id: 3, title: "No budget", votes: 1, tied: false },
        ],
        top: [2, 1, 3],
        places: undefined,
      },
      advance: { allowed: true, blocked_by: [] },
    }),
  });
  render(<PressDayConsole id={7} />);

  const picker = await shown(() => screen.getByRole("form", { name: "Break the tie" }));
  expect(screen.getByRole("button", { name: "Advance to 08 The correction" })).toBeDisabled();
  expect(screen.getByText("Break the tie first")).toBeInTheDocument();
  expect(picker).toHaveTextContent("Top item 3: No budget");
  const set = within(picker).getByRole("button", { name: "Set the top items" });
  expect(set).toBeDisabled();

  // Each tied place is an underline field, like every other field.
  expect(screen.getByLabelText("Lead story").closest(".ae-field")).not.toBeNull();
  fireEvent.change(screen.getByLabelText("Lead story"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Top item 2"), { target: { value: "2" } });
  // The same item in two places can't be sent.
  expect(set).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Top item 2"), { target: { value: "1" } });
  fireEvent.click(set);

  await shown(() => expect(screen.queryByRole("form", { name: "Break the tie" })).not.toBeInTheDocument());
  expect(sent(calls, "/api/press-days/7/tie-break/")).toEqual([{ top: [2, 1, 3] }]);
  const results = screen.getByRole("list", { name: "Results" });
  expect(within(results).getByLabelText("Nobody tested: 4 votes")).toHaveTextContent("Lead story");
  expect(screen.getByRole("button", { name: "Advance to 08 The correction" })).toBeEnabled();
});

// The shared screen

function onScreen(vote: Vote): ScreenState {
  return {
    decision_name: "Launch in April",
    edition_date: "2027-04-01",
    story: "We ship on the first.",
    success: "",
    join_code: "ABC234",
    phase: phase("07"),
    seconds_left: null,
    phase_clock: null,
    writing_seconds: 300,
  prompt_at_seconds_left: 150,
  notes_so_far: null,
    here: 3,
    round: null,
    board: null,
    vote,
    correction: null,
    closing: null,
  };
}

function screenApi(vote: Vote) {
  visit("/screen/tok/");
  stubApi({ "GET /api/screen/tok/": () => Response.json(onScreen(vote)) });
}

test("before the reveal the screen shows how many have voted and when the results come", async () => {
  useFakePolling();
  screenApi({ ...OPEN, in: 1 });
  render(<SharedScreen token="tok" />);

  expect(await shown(() => screen.getByText("Votes in: 1 of 3"))).toBeInTheDocument();
  expect(screen.getByText("Results after everyone has voted")).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Results" })).not.toBeInTheDocument();
});

test("after the reveal the screen shows bars highest first with the lead marked", async () => {
  useFakePolling();
  screenApi(REVEALED);
  render(<SharedScreen token="tok" />);

  const results = await shown(() => screen.getByRole("list", { name: "Results" }));
  expect(results).toHaveClass("ae-votes-lg");
  const bars = within(results).getAllByLabelText(/votes?$/);
  expect(bars.map((b) => b.getAttribute("aria-label"))).toEqual([
    "We hired late: 5 votes",
    "Nobody tested: 3 votes",
    "No budget: 1 vote",
  ]);
  expect(within(results).getAllByText("Lead story")).toHaveLength(1);
  expect(bars[0]).toHaveTextContent("Lead story");
  expect(screen.queryByText("Tie: the facilitator decides")).not.toBeInTheDocument();
});

test("tied bars show side by side marked for the facilitator to decide, with no lead yet", async () => {
  useFakePolling();
  screenApi(TIED);
  render(<SharedScreen token="tok" />);

  const results = await shown(() => screen.getByRole("list", { name: "Results" }));
  const rows = within(results).getAllByRole("listitem");
  expect(rows).toHaveLength(2);
  expect(within(rows[0]!).getAllByText("Tie: the facilitator decides")).toHaveLength(2);
  expect(rows[0]).toHaveTextContent(/We hired late.*Nobody tested/);
  expect(screen.queryByText("Lead story")).not.toBeInTheDocument();
});
