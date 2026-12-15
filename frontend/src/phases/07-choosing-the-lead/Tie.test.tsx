import { fireEvent, render, screen } from "@testing-library/react";

import type { ConsoleRevote, ConsoleVote, JoinedPhoneState, PhoneVote, ScreenVote, Tie } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import { BENS_PHONE, SCREEN_ROOM, consoleApi, phase, phoneApi, sent, shown, stubApi, useFakePolling, visit, wait } from "../../testApi";
import { ConsoleVotePanel } from "./Vote";

/** Revealed: We hired late 5, Nobody tested 3, then No budget and Prices changed on 2 each. */
const REVEALED = {
  watch: [],
  due: 3,
  in: 4,
  of: 4,
  revealed: true,
  results: [
    { id: 1, title: "We hired late", votes: 5, tied: false },
    { id: 2, title: "Nobody tested", votes: 3, tied: false },
    { id: 3, title: "No budget", votes: 2, tied: true },
    { id: 4, title: "Prices changed", votes: 2, tied: true },
  ],
  top: null,
};

const AT_THIRD: Tie = { place: "third", items: [3, 4], votes: 2, carry: true, revote: true };

const CONSOLE: ConsoleVote = {
  ...REVEALED,
  voted: ["Ana", "Ben", "Cy", "Dee"],
  places: [[1], [2], [3, 4]],
  tie: AT_THIRD,
  revote: null,
};

const RUNNING: ConsoleRevote = { items: [3, 4], in: 1, of: 4, shown: false, counts: null };

function onConsole(vote: Partial<ConsoleVote>) {
  return { phase: phase("07"), vote: { ...CONSOLE, ...vote } };
}

const tieBreak = () => screen.getByRole("region", { name: "Tie-break" });
const button = (name: string) => screen.queryByRole("button", { name });
const chooser = () => screen.queryByRole("form", { name: "Break the tie" });

beforeEach(() => visit("/press-days/7/"));

// The console

test("a pair at third place can be carried or revoted, and the chooser stays away", async () => {
  useFakePolling();
  const { calls } = consoleApi(onConsole({}), {
    "POST /api/press-days/7/carry/": () => onConsole({ tie: null, places: undefined, top: [1, 2, 3, 4] }),
  });
  render(<PressDayConsole id={7} />);

  const panel = await shown(tieBreak);
  expect(panel).toHaveTextContent("HoldTie at third place");
  expect(panel).toHaveTextContent("“No budget” and “Prices changed” both have 2 votes. You decide.");
  expect(panel).toHaveTextContent("Carry both Correct 4 items · adds ~6 min");
  expect(panel).toHaveTextContent("Quick revote 1 vote each, between the two · ~30 sec");
  expect(chooser()).not.toBeInTheDocument();

  fireEvent.click(button("Carry both")!);
  await shown(() => expect(button("Carry both")).not.toBeInTheDocument());
  expect(sent(calls, "/api/press-days/7/carry/")).toHaveLength(1);
});

test("a pair tied for the lead gets a quick revote and the chooser, not carrying", async () => {
  useFakePolling();
  const lead: Tie = { place: "lead", items: [1, 2], votes: 4, carry: false, revote: true };
  const { calls } = consoleApi(onConsole({ tie: lead, places: [[1, 2], [1, 2], [3]] }), {
    "POST /api/press-days/7/revote/": () => onConsole({ tie: { ...lead, revote: false }, revote: { ...RUNNING, items: [1, 2], in: 0 } }),
  });
  render(<PressDayConsole id={7} />);

  expect(await shown(tieBreak)).toHaveTextContent("Tie for the lead“We hired late” and “Nobody tested” both have 4 votes.");
  expect(button("Carry both")).not.toBeInTheDocument();
  expect(chooser()).toBeInTheDocument();

  fireEvent.click(button("Quick revote")!);
  await shown(() => expect(screen.getByText("Revote on phones · hidden until all 4 vote")).toBeInTheDocument());
  expect(sent(calls, "/api/press-days/7/revote/")).toHaveLength(1);
  // While the revote runs, only showing it is offered.
  expect(chooser()).not.toBeInTheDocument();
  expect(button("Quick revote")).not.toBeInTheDocument();
});

test("three or more tied keep only today's chooser", async () => {
  useFakePolling();
  const three: Tie = { place: "third", items: [2, 3, 4], votes: 2, carry: false, revote: false };
  consoleApi(onConsole({ tie: three, places: [[1], [2, 3, 4], [2, 3, 4]] }));
  render(<PressDayConsole id={7} />);

  expect(await shown(tieBreak)).toHaveTextContent("“Nobody tested”, “No budget” and “Prices changed” all have 2 votes.");
  expect(button("Carry both")).not.toBeInTheDocument();
  expect(button("Quick revote")).not.toBeInTheDocument();
  expect(chooser()).toBeInTheDocument();
});

test("the revote is shown once everyone is in", async () => {
  useFakePolling();
  const running = { tie: { ...AT_THIRD, revote: false }, revote: RUNNING };
  const shownRevote = { ...RUNNING, in: 4, shown: true, counts: { "3": 1, "4": 3 } };
  const { server, calls } = consoleApi(onConsole(running), {
    "POST /api/press-days/7/revote/show/": () => onConsole({
      tie: null,
      places: undefined,
      top: [1, 2, 4],
      revote: shownRevote,
      watch: [{ id: 3, rank: 4, title: "No budget" }],
    }),
  });
  render(<PressDayConsole id={7} />);

  expect(await shown(() => button("Show the revote"))).toBeDisabled();
  expect(button("Carry both")).not.toBeInTheDocument();
  server.state = { ...server.state, ...onConsole({ ...running, revote: { ...RUNNING, in: 4 } }) };
  await wait(1000);
  expect(button("Show the revote")).toBeEnabled();
  fireEvent.click(button("Show the revote")!);

  expect(await shown(() => screen.getByText("✓ Revote: Prices changed 3 – 1. No budget moves to the watch list."))).toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/revote/show/")).toHaveLength(1);
  expect(button("Show the revote")).not.toBeInTheDocument();
});

test("an even revote says so and leaves carrying", async () => {
  useFakePolling();
  const even = { ...RUNNING, in: 4, shown: true, counts: { "3": 2, "4": 2 } };
  consoleApi(onConsole({ tie: { ...AT_THIRD, revote: false }, revote: even }));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("The revote tied too. You decide."))).toBeInTheDocument();
  expect(button("Carry both")).toBeInTheDocument();
  expect(button("Quick revote")).not.toBeInTheDocument();
});

test("looking back, the tie panel shows its outcome with no controls", () => {
  const done = { ...RUNNING, in: 4, shown: true, counts: { "3": 3, "4": 1 } };
  const noop = () => Promise.resolve();
  render(
    <ConsoleVotePanel
      vote={{ ...CONSOLE, tie: null, places: undefined, top: [1, 2, 3], revote: done }}
      readOnly
      onReveal={noop}
      onBreakTie={noop}
      onCarry={noop}
      onRevote={noop}
      onShowRevote={noop}
    />,
  );
  expect(screen.getByText("✓ Revote: No budget 3 – 1.")).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toHaveLength(0);
});

// The shared screen

function onScreen(vote: Partial<ScreenVote>) {
  visit("/screen/tok/");
  const state = { ...SCREEN_ROOM, phase: phase("07"), vote: { ...REVEALED, tie: AT_THIRD, revote: null, ...vote } };
  stubApi({ "GET /api/screen/tok/": () => Response.json(state) });
  render(<SharedScreen token="tok" />);
}

test.each([
  [AT_THIRD, "Tie at 3rdThe facilitator will carry both forward or call a quick revote. The lead and two more get a correction; the next two go on the watch list."],
  [{ ...AT_THIRD, place: "lead", items: [1, 2], carry: false }, "Tie for the leadThe facilitator will call a quick revote or choose."],
  [{ ...AT_THIRD, items: [2, 3, 4], carry: false, revote: false }, "The facilitator will choose."],
] as [Tie, string][])("the screen captions an open tie", async (tie, caption) => {
  useFakePolling();
  onScreen({ tie });
  await shown(() => screen.getByRole("list", { name: "Results" }));
  expect(document.body).toHaveTextContent(caption);
});

test("during a revote the screen counts who is in", async () => {
  useFakePolling();
  onScreen({ tie: { ...AT_THIRD, revote: false }, revote: { in: 2, of: 4 } });
  expect(await shown(() => screen.getByText("Quick revote on phones · 2 of 4 in"))).toBeInTheDocument();
  expect(screen.queryByText(/carry both forward/)).not.toBeInTheDocument();
});

test("with no tie the screen has no caption", async () => {
  useFakePolling();
  onScreen({ tie: null, top: [1, 2, 3] });
  await shown(() => screen.getByRole("list", { name: "Results" }));
  expect(screen.queryByText(/The facilitator will/)).not.toBeInTheDocument();
});

// The phone

const PHONE_REVOTE: PhoneVote = {
  ...REVEALED,
  tie: { ...AT_THIRD, revote: false },
  items: REVEALED.results,
  mine: null,
  revote: {
    items: [
      { id: 3, title: "No budget" },
      { id: 4, title: "Prices changed" },
    ],
    mine: null,
  },
};

function phoneWith(vote: PhoneVote): JoinedPhoneState {
  return { ...BENS_PHONE, phase: phase("07"), vote };
}

test("a phone owing a revote picks one of the two in place of the results", async () => {
  visit("/join/");
  useFakePolling();
  const calls = phoneApi(phoneWith(PHONE_REVOTE), {
    "POST /api/phone/revote/": () => phoneWith({ ...PHONE_REVOTE, revote: { ...PHONE_REVOTE.revote!, mine: 4 } }),
  });
  render(<Phone />);

  expect(await shown(() => screen.getByText(`Quick revote · ${BENS_PHONE.name}`))).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Which one goes in?" })).toBeInTheDocument();
  expect(screen.queryByRole("list", { name: "Results" })).not.toBeInTheDocument();
  expect(screen.getByText("Nobody sees your revote; only the two counts are shown.")).toBeInTheDocument();

  fireEvent.click(screen.getByRole("button", { name: "Prices changed" }));
  expect(await shown(() => screen.getByRole("heading", { name: "✓ Revote in" }))).toBeInTheDocument();
  expect(sent(calls, "/api/phone/revote/")).toEqual([{ item: 4 }]);
  expect(screen.queryByRole("button", { name: "Prices changed" })).not.toBeInTheDocument();
});
