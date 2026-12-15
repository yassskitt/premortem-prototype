import { fireEvent, render, screen, within } from "@testing-library/react";

import type { ConsoleCorrectionItem, ConsoleState, ConsoleWatchItem } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import {
  BENS_PHONE_IN_08,
  CONSOLE_ROOM,
  consoleApi,
  consoleServer,
  correctionItem,
  inEight,
  ITEM_HIRED,
  ITEM_TESTED,
  lookBack,
  mainColumn,
  phase,
  phoneApi,
  SCREEN_IN_08,
  sent,
  shown,
  useFakePolling,
  visit,
  visitScreen,
  wait,
  writingControls,
} from "../../testApi";

beforeEach(() => visit("/join/"));

const METERING: ConsoleWatchItem = { id: 4, rank: 4, title: "Metering lagged", sign: "", votes: 2 };
const PRICING: ConsoleWatchItem = { id: 5, rank: 5, title: "Prices changed", sign: "Churn over 5%", votes: 1 };

function correcting(
  items: ConsoleCorrectionItem[],
  watch: ConsoleWatchItem[],
): Partial<ConsoleState> {
  return { phase: phase("08"), contributors: CONSOLE_ROOM, here: 2, correction: { working: items[0]?.id ?? null, items, watch } };
}

// The console

test("below the editor, each watch-list item takes only a sign, saved 300 ms after typing stops", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED], [METERING, PRICING]), {
    "PATCH /api/press-days/7/correction/4/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  const list = await shown(() => screen.getByRole("region", { name: "Watch list" }));
  expect(list).toHaveTextContent(
    "Watch list · ranks 4–5Signs to watch only. No owner, no fix.4 · Metering lagged · 2 votes",
  );
  expect(list).toHaveTextContent("5 · Prices changed · 1 vote");
  const field = within(list).getByLabelText("Sign to watch: Metering lagged");
  expect(field).toHaveAttribute("placeholder", "Add a sign to watch…");
  expect(within(list).getByLabelText("Sign to watch: Prices changed")).toHaveValue("Churn over 5%");

  fireEvent.change(field, { target: { value: "  Invoices late twice  " } });
  await wait(299);
  expect(sent(calls, "/api/press-days/7/correction/4/")).toEqual([]);
  await wait(1);
  expect(sent(calls, "/api/press-days/7/correction/4/")).toEqual([{ sign: "Invoices late twice" }]);
});

test("one watch-list item is headed by its rank alone, and an empty watch list isn't shown", async () => {
  useFakePolling();
  const { server } = consoleServer(correcting([ITEM_HIRED], [METERING]));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Watch list · rank 4"))).toBeInTheDocument();
  server.state = { ...server.state, ...correcting([ITEM_HIRED], []) };
  await wait(1000);
  expect(screen.queryByRole("region", { name: "Watch list" })).not.toBeInTheDocument();
});

test("from 10, looking back at 08 shows each watch-list sign as text and nothing that writes", async () => {
  const eight = inEight();
  consoleServer({ ...eight, phase: phase("10"), correction: { ...eight.correction!, watch: [METERING, PRICING] } });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Look back at 08 The correction" });

  lookBack("08 The correction");

  const list = within(mainColumn()).getByRole("region", { name: "Watch list" });
  expect(list).toHaveTextContent("4 · Metering lagged · 2 votesSign to watch to come");
  expect(list).toHaveTextContent("5 · Prices changed · 1 voteWatch: Churn over 5%");
  expect(writingControls()).toEqual([]);
});

// L4

test("while the first incomplete item lacks a fix, L4's Accept risk accepts it and focuses its reason", async () => {
  useFakePolling();
  const accepted = correctionItem(1, "We hired late", { accepted: true });
  const { calls } = consoleApi(correcting([ITEM_HIRED, ITEM_TESTED], []), {
    "PATCH /api/press-days/7/correction/1/": () => ({ correction: { working: 1, items: [accepted, ITEM_TESTED], watch: [] } }),
  });
  render(<PressDayConsole id={7} />);

  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  expect(within(banner).getByRole("button", { name: "Go to 1" })).toBeInTheDocument();
  fireEvent.click(within(banner).getByRole("button", { name: "Accept risk" }));
  await wait(0);

  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ accepted: true }]);
  expect(screen.getByLabelText("Why we accept this risk")).toHaveFocus();
  const after = screen.getByRole("region", { name: "Live checks" });
  expect(
    within(after).getByText(
      "Not ready to print: 1 · We hired late needs a reason to accept the risk, an owner and a sign to watch",
    ),
  ).toBeInTheDocument();
  expect(within(after).queryByRole("button", { name: "Accept risk" })).not.toBeInTheDocument();
});

test("L4 offers Accept risk only while the item lacks its fix", async () => {
  useFakePolling();
  const fixed = correctionItem(1, "We hired late", { fix: "Hire in January" });
  consoleApi(correcting([fixed, ITEM_TESTED], []));
  render(<PressDayConsole id={7} />);

  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  expect(within(banner).getByRole("button", { name: "Go to 1" })).toBeInTheDocument();
  expect(within(banner).queryByRole("button", { name: "Accept risk" })).not.toBeInTheDocument();
});

// The screen and phones

test("under the rail the screen lists the watch list's titles", async () => {
  useFakePolling();
  visitScreen({ ...SCREEN_IN_08, correction: { working: 1, items: [ITEM_HIRED], watch: [METERING, PRICING] } });
  render(<SharedScreen token="tok" />);

  const rail = await shown(() => screen.getByRole("complementary", { name: "Corrections in order" }));
  const watch = within(rail).getByRole("list", { name: "Watch list" });
  expect(within(rail).getByText("Watch list", { selector: ".ae-kicker" })).toBeInTheDocument();
  expect(within(watch).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "Metering lagged",
    "Prices changed",
  ]);
});

test("the screen shows no watch list when it is empty", async () => {
  useFakePolling();
  visitScreen({ ...SCREEN_IN_08, correction: { working: 1, items: [ITEM_HIRED], watch: [] } });
  render(<SharedScreen token="tok" />);

  await shown(() => screen.getByRole("complementary", { name: "Corrections in order" }));
  expect(screen.queryByText("Watch list")).not.toBeInTheDocument();
});

test("under the ranked list a phone lists the watch list with each sign or that it's to come", async () => {
  useFakePolling();
  phoneApi({ ...BENS_PHONE_IN_08, correction: { working: 1, items: [ITEM_HIRED], watch: [METERING, PRICING] } });
  render(<Phone />);

  await shown(() => screen.getByText("Watch list · no owner"));
  const items = within(screen.getByRole("list", { name: "Watch list" })).getAllByRole("listitem");
  expect(items.map((li) => li.textContent)).toEqual([
    "4 · Metering laggedSign to watch to come",
    "5 · Prices changedWatch: Churn over 5%",
  ]);
  expect(screen.queryByText("1 vote")).not.toBeInTheDocument();
});
