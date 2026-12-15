import { fireEvent, render, screen, within } from "@testing-library/react";

import type { ConsoleCorrectionItem, ConsoleState } from "../../api";
import { PressDayConsole } from "../../Console";
import { Phone } from "../../Phone";
import { SharedScreen } from "../../SharedScreen";
import {
  BENS_PHONE_IN_08,
  blocked,
  CONSOLE_ROOM,
  consoleApi,
  consoleServer,
  correctionItem,
  ITEM_HIRED,
  ITEM_LATE,
  inEight,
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
import { ConsoleCorrection } from "./Correction";


beforeEach(() => visit("/join/"));

function correcting(items: ConsoleCorrectionItem[], working = items[0]?.id ?? null): Partial<ConsoleState> {
  return { phase: phase("08"), contributors: CONSOLE_ROOM, here: 2, correction: { working, items, watch: [] } };
}

const ONE_OWNER = "One person, not a team.";
const field = (label: string) => screen.getByLabelText(label);
const type = (label: string, text: string) => fireEvent.change(field(label), { target: { value: text } });

// The console in 08

const FIX = "What we'll do differently";
const REASON = "Why we accept this risk";

test("a correction field saves 300 ms after typing stops, one field at a time", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED, ITEM_TESTED]), {
    "PATCH /api/press-days/7/correction/1/": (body) => ({
      correction: {
        working: 1,
        items: [correctionItem(1, "We hired late", body as Partial<ConsoleCorrectionItem>), ITEM_TESTED],
        watch: [],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  expect(screen.getAllByText(ONE_OWNER)).toHaveLength(1);
  fireEvent.focus(field(FIX));
  type(FIX, "Hire");
  await wait(200);
  type(FIX, "Hire in January ");
  await wait(299);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([]);
  await wait(1);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ fix: "Hire in January" }]);
  // What's typed stays while the field is in use, though polls bring the saved value.
  await wait(1000);
  expect(field(FIX)).toHaveValue("Hire in January ");
  fireEvent.blur(field(FIX));
  expect(field(FIX)).toHaveValue("Hire in January");
});

test("an owner named in the room is saved as that contributor, any other name as someone not in the room", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field("Owner"));
  type("Owner", "Ana");
  await wait(300);
  type("Owner", "Dana from finance");
  await wait(300);
  type("Sign to watch", "No offer by February");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([
    { owner_id: 1 },
    { owner_name: "Dana from finance" },
    { sign: "No offer by February" },
  ]);
});

test("moving to the next item before a field saves still saves what was typed", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED, ITEM_TESTED]), {
    "PATCH /api/press-days/7/correction/1/": () => ({}),
    "PUT /api/press-days/7/correction/working/": () => ({ correction: { working: 2, items: [ITEM_HIRED, ITEM_TESTED], watch: [] } }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  fireEvent.focus(field(FIX));
  type(FIX, "Hire in January");
  await wait(100);
  fireEvent.blur(field(FIX));
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  await wait(1000);
  expect(sent(calls, "/api/press-days/7/correction/1/")).toEqual([{ fix: "Hire in January" }]);
});

test("an emptied field is not sent", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_TESTED]), {
    "PATCH /api/press-days/7/correction/2/": () => ({}),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => field(FIX));
  type(FIX, "   ");
  await wait(300);
  expect(sent(calls, "/api/press-days/7/correction/2/")).toEqual([]);
  expect(field(FIX)).toHaveValue("Test in March");
});

test("only the working item's editor shows, with its rank, votes, labels and placeholders", async () => {
  useFakePolling();
  consoleApi(
    correcting([
      { ...ITEM_HIRED, votes: 5 },
      { ...ITEM_TESTED, votes: 3 },
    ]),
  );
  render(<PressDayConsole id={7} />);

  const editor = await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(editor).toHaveTextContent("The lead · 5 votes");
  expect(within(editor).getByRole("heading", { name: "We hired late" })).toBeInTheDocument();
  expect(within(editor).getByRole("list", { name: "Pieces in We hired late" })).toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Nobody tested" })).not.toBeInTheDocument();
  expect(field(FIX)).toHaveAttribute("placeholder", "A concrete change to the plan, not “communicate better”");
  expect(field("Owner")).toHaveAttribute("placeholder", "Choose a named owner…");
  expect(field("Owner")).toHaveAccessibleDescription(ONE_OWNER);
  expect(within(editor).getByRole("heading", { name: "Signs to watch" })).toBeInTheDocument();
  expect(field("Sign to watch")).toHaveAttribute("placeholder", "We'd know it's happening when…");
  expect(screen.queryByRole("button", { name: /on the screen/ })).not.toBeInTheDocument();
  for (const name of ["Fix it", "Accept the risk", "Previous", "Next item"]) {
    const control = within(editor).getByRole(name.includes("risk") || name === "Fix it" ? "radio" : "button", { name });
    expect(control).not.toHaveClass("ae-btn-primary");
  }
  expect(screen.getAllByRole("button").filter((b) => b.classList.contains("ae-btn-primary"))).toEqual([
    screen.getByRole("button", { name: "Advance to 10 Corrected edition" }),
  ]);
});

test("Fix it or Accept the risk saves accepted and relabels the text, keeping what was typed", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_TESTED]), {
    "PATCH /api/press-days/7/correction/2/": (body) => ({
      correction: { working: 2, items: [{ ...ITEM_TESTED, ...(body as object) }], watch: [] },
    }),
  });
  render(<PressDayConsole id={7} />);

  const response = await shown(() => screen.getByRole("radiogroup", { name: "Response" }));
  const fix = within(response).getByRole("radio", { name: "Fix it" });
  const accept = within(response).getByRole("radio", {
    name: "Accept the risk",
  });
  expect(fix).toHaveAttribute("aria-checked", "true");
  expect(accept).toHaveAttribute("aria-checked", "false");
  fireEvent.click(fix);
  fireEvent.click(accept);

  await shown(() => field(REASON));
  expect(accept).toHaveAttribute("aria-checked", "true");
  expect(field(REASON)).toHaveValue("Test in March");
  expect(field(REASON)).toHaveAttribute(
    "placeholder",
    "e.g. Preventing it costs more than it would if it happened, because…",
  );
  expect(screen.queryByLabelText(FIX)).not.toBeInTheDocument();
  expect(sent(calls, "/api/press-days/7/correction/2/")).toEqual([{ accepted: true }]);
});

test("Previous and Next item set the working item and stop at each end", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED, ITEM_TESTED, ITEM_LATE]), {
    "PUT /api/press-days/7/correction/working/": (body) => ({
      correction: {
        working: (body as { item: number }).item,
        items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE],
        watch: [],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  const second = await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  expect(second).toHaveTextContent("No. 2");
  fireEvent.click(screen.getByRole("button", { name: "Next item" }));
  await shown(() => screen.getByRole("region", { name: "The lease ran late" }));
  expect(screen.getByRole("button", { name: "Next item" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Previous" }));
  await shown(() => screen.getByRole("region", { name: "Nobody tested" }));
  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([{ item: 2 }, { item: 3 }, { item: 2 }]);
});

test("with one top item Previous and Next are both disabled", async () => {
  useFakePolling();
  consoleApi(correcting([ITEM_HIRED]));
  render(<PressDayConsole id={7} />);

  await shown(() => screen.getByRole("region", { name: "We hired late" }));
  expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Next item" })).toBeDisabled();
  expect(screen.getByRole("complementary", { name: "Before we go to print" })).toHaveTextContent(
    "0/1 top items complete",
  );
});

test("Before we go to print counts complete items and marks what each has", async () => {
  useFakePolling();
  const reasonless = correctionItem(4, "Prices changed", {
    accepted: true,
    owner: "Ana",
    owner_id: 1,
  });
  consoleApi(correcting([ITEM_HIRED, ITEM_TESTED, reasonless]));
  render(<PressDayConsole id={7} />);

  const panel = await shown(() => screen.getByRole("complementary", { name: "Before we go to print" }));
  expect(panel).toHaveTextContent("Before we go to print");
  expect(panel).toHaveTextContent("1/3 top items complete");
  const rows = within(panel)
    .getAllByRole("listitem")
    .filter((li) => li.querySelector("ul"));
  expect(rows.map((r) => r.textContent)).toEqual([
    "1 · We hired late○ Fix○ Owner○ Sign to watch",
    "2 · Nobody tested✓ Fix✓ Owner✓ Sign to watch",
    "3 · Prices changed○ Risk accepted✓ Owner○ Sign to watch",
  ]);
  expect(panel).toHaveTextContent(
    "The corrected edition prints only when each top item has a fix or an accepted risk, a named owner and a sign to watch.",
  );
});

test("until every top item is complete the console shows Not ready to print, naming what's missing", async () => {
  useFakePolling();
  const partly = correctionItem(1, "We hired late", { fix: "Hire in January" });
  const accepting = correctionItem(3, "The lease ran late", {
    accepted: true,
    owner: "Dee",
  });
  consoleApi({ ...correcting([partly, ITEM_TESTED, accepting]), advance: blocked("Not ready to print") }, {
    "PATCH /api/press-days/7/correction/1/": () => ({
      correction: {
        working: 1,
        items: [
          {
            ...partly,
            owner: "Ana",
            owner_id: 1,
            sign: "No offer",
            missing: [],
          },
          ITEM_TESTED,
          ITEM_LATE,
        ],
        watch: [],
      },
    }),
  });
  render(<PressDayConsole id={7} />);

  const banner = await shown(() => screen.getByRole("region", { name: "Live checks" }));
  expect(within(banner).getByText("Needed")).toHaveClass("ae-chip-needed");
  expect(within(banner).getByText("L4")).toBeInTheDocument();
  expect(within(banner).getByText("Not ready to print: 1 · We hired late needs an owner and a sign to watch")).toBeInTheDocument();
  expect(
    within(banner).getByText("Every top item needs a fix or an accepted risk, an owner and a sign to watch."),
  ).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toHaveClass("ae-btn-secondary");
  expect(screen.getByText("Not ready to print")).toBeInTheDocument();

  type("Sign to watch", "No offer");
  await wait(300);
  expect(
    within(screen.getByRole("region", { name: "Live checks" })).getByText(
      "Not ready to print: 3 · The lease ran late needs a sign to watch",
    ),
  ).toBeInTheDocument();
});

test("Go to N makes the first incomplete item the working one and focuses its first missing field", async () => {
  useFakePolling();
  const partly = correctionItem(1, "We hired late", { fix: "Hire in January" });
  const { calls } = consoleApi(correcting([partly, ITEM_TESTED], 2), {
    "PUT /api/press-days/7/correction/working/": () => ({ correction: { working: 1, items: [partly, ITEM_TESTED], watch: [] } }),
  });
  render(<PressDayConsole id={7} />);

  const goTo = await shown(() => screen.getByRole("button", { name: "Go to 1" }));
  expect(goTo).toHaveClass("ae-btn-fix");
  fireEvent.click(goTo);
  await wait(0);

  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([{ item: 1 }]);
  expect(field("Owner")).toHaveFocus();
  expect(field("Owner")).toHaveAttribute("id", "owner-1");
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
});

test("Go to N on the working item focuses its missing field without moving the room", async () => {
  useFakePolling();
  const { calls } = consoleApi(correcting([ITEM_HIRED, ITEM_TESTED]));
  render(<PressDayConsole id={7} />);

  fireEvent.click(await shown(() => screen.getByRole("button", { name: "Go to 1" })));
  await wait(0);

  expect(sent(calls, "/api/press-days/7/correction/working/")).toEqual([]);
  expect(field(FIX)).toHaveFocus();
});

test("Go to N ends a look back", async () => {
  useFakePolling();
  consoleApi(correcting([ITEM_HIRED, ITEM_TESTED]));
  render(<PressDayConsole id={7} />);
  await shown(() => screen.getByRole("button", { name: "Go to 1" }));

  fireEvent.click(screen.getByRole("button", { name: "Look back at 07 Choosing the lead" }));
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Choosing the lead");
  fireEvent.click(screen.getByRole("button", { name: "Go to 1" }));
  await wait(0);

  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("The correction");
  expect(field(FIX)).toHaveFocus();
});

test("with no top items there is nothing to correct, no panel, and the console can advance at once", async () => {
  useFakePolling();
  consoleApi(correcting([]));
  render(<PressDayConsole id={7} />);

  expect(await shown(() => screen.getByText("Nothing to correct"))).toBeInTheDocument();
  expect(screen.queryByText("Before we go to print")).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Advance to 10 Corrected edition" })).toBeEnabled();
  expect(screen.queryByText(/Not ready to print/)).not.toBeInTheDocument();
});

test("from 10, looking back at 08 shows each fix as text and nothing that writes", async () => {
  consoleServer({ ...inEight(), phase: phase("10") });
  render(<PressDayConsole id={7} />);
  await screen.findByRole("button", { name: "Look back at 08 The correction" });

  lookBack("08 The correction");

  expect(within(mainColumn()).getByLabelText("Correction for Hiring")).toHaveTextContent("What we'll do differentlyHire in JanuaryOwnerAnaSign to watchNo offers out by February");
  expect(writingControls()).toEqual([]);
  // The screen has moved on to 10, so the working item isn't marked as on it.
  expect(screen.queryByText("On the screen and phones")).not.toBeInTheDocument();
});

// The screen and phones in 08

// The screen and phones in 08

test("the screen shows the working item and follows each change within a second", async () => {
  useFakePolling();
  const server = visitScreen(SCREEN_IN_08);
  render(<SharedScreen token="tok" />);

  expect(await shown(() => screen.getByRole("heading", { name: "We hired late" }))).toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Pieces in We hired late" })).toHaveTextContent(
    "Ben: We hired late, said Ben",
  );
  expect(screen.getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yetOwnerNot yetEarly signsWhat would tell us early that this is happening anyway?",
  );
  expect(screen.queryByRole("heading", { name: "Nobody tested" })).not.toBeInTheDocument();

  server.state = {
    ...SCREEN_IN_08,
    correction: { working: 2, items: [ITEM_HIRED, ITEM_TESTED], watch: [] },
  };
  await wait(1000);
  expect(screen.getByRole("heading", { name: "Nobody tested" })).toBeInTheDocument();
  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenEarly signsNo test plan by March 1",
  );

  server.state = {
    ...SCREEN_IN_08,
    correction: {
      working: 2,
      items: [ITEM_HIRED, { ...ITEM_TESTED, fix: "Test in February", accepted: true }],
      watch: [],
    },
  };
  await wait(1000);
  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "Why we accept this riskTest in February",
  );
});

test("the screen's rail lists the top items in order, each Done, Now or Next", async () => {
  useFakePolling();
  const server = visitScreen({
    ...SCREEN_IN_08,
    correction: { working: 3, items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE], watch: [] },
  });
  render(<SharedScreen token="tok" />);

  const rail = await shown(() => screen.getByRole("complementary", { name: "Corrections in order" }));
  expect(rail).toHaveTextContent("The lead and two more");
  expect(
    within(rail)
      .getAllByRole("listitem")
      .map((li) => li.textContent),
  ).toEqual([
    "The lead We hired lateNext",
    "No. 2 Nobody tested · Owner · BenDone",
    "No. 3 The lease ran late · Owner · DeeNow",
  ]);

  server.state = {
    ...SCREEN_IN_08,
    correction: { working: 2, items: [ITEM_HIRED, ITEM_TESTED], watch: [] },
  };
  await wait(1000);
  expect(rail).toHaveTextContent("The lead and one more");
  server.state = { ...SCREEN_IN_08, correction: { working: 1, items: [ITEM_HIRED], watch: [] } };
  await wait(1000);
  expect(within(rail).getByText("The lead", { selector: ".ae-kicker" })).toBeInTheDocument();
});

test("with no top items the screen has nothing to correct and no rail", async () => {
  useFakePolling();
  visitScreen({ ...SCREEN_IN_08, correction: { working: null, items: [], watch: [] } });
  render(<SharedScreen token="tok" />);

  expect(await shown(() => screen.getByText("Nothing to correct"))).toBeInTheDocument();
  expect(screen.queryByRole("complementary", { name: "Corrections in order" })).not.toBeInTheDocument();
});

test("the phone lists every top item in order, tagged, read-only", async () => {
  useFakePolling();
  phoneApi({
    ...BENS_PHONE_IN_08,
    correction: { working: 2, items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE], watch: [] },
  });
  render(<Phone />);

  expect(await shown(() => screen.getByText("Follow along"))).toBeInTheDocument();
  expect(screen.getByText("A fix and an owner on each.")).toBeInTheDocument();
  const items = within(screen.getByRole("list", { name: "Corrections in order" })).getAllByRole("listitem");
  expect(items.map((li) => li.getAttribute("aria-label"))).toEqual([
    "We hired late",
    "Nobody tested",
    "The lease ran late",
  ]);
  expect(items[0]).toHaveTextContent("The lead · Next");
  expect(within(items[0]!).getByLabelText("Correction for We hired late")).toHaveTextContent(
    "What we'll do differentlyNot yetOwnerNot yetSign to watchNo sign to watch yet. What would tell us early?",
  );
  expect(items[1]).toHaveTextContent("No. 2 · Now");
  expect(items[1]).toHaveTextContent("No test plan by March 1");
  expect(items[2]).toHaveTextContent("No. 3 · Next");
  expect(items[2]).toHaveTextContent("Why we accept this riskSign by June");
  expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  expect(screen.getByText("Read-only. Ideas? Say them out loud; the facilitator captures them.")).toBeInTheDocument();
});

// Closing answers on the phone
test("a read-only correction shows each item's fix, owner and sign as text, and no controls", () => {
  render(
    <ConsoleCorrection
      correction={{ working: 1, items: [ITEM_HIRED, ITEM_TESTED, ITEM_LATE], watch: [] }}
      contributors={CONSOLE_ROOM}
      onSave={vi.fn()}
      onWorkOn={vi.fn()}
      readOnly
    />,
  );

  expect(screen.getByLabelText("Correction for Nobody tested")).toHaveTextContent(
    "What we'll do differentlyTest in MarchOwnerBenSign to watchNo test plan by March 1",
  );
  expect(screen.getByLabelText("Correction for The lease ran late")).toHaveTextContent(
    "Why we accept this riskSign by June",
  );
  expect(screen.getByLabelText("Correction for We hired late")).toHaveTextContent("Not yet");
  expect(screen.getByRole("region", { name: "We hired late" })).toHaveTextContent("The lead");
  expect(screen.queryByRole("radiogroup")).not.toBeInTheDocument();
  expect(screen.queryByText("Before we go to print")).not.toBeInTheDocument();
  expect(screen.getByRole("list", { name: "Pieces in We hired late" })).toBeInTheDocument();
  expect(screen.queryAllByRole("button")).toEqual([]);
  expect(screen.queryAllByRole("textbox")).toEqual([]);
  expect(screen.queryAllByRole("combobox")).toEqual([]);
  expect(screen.queryByText("On the screen and phones")).not.toBeInTheDocument();
  expect(screen.queryByText(ONE_OWNER)).not.toBeInTheDocument();
});
test("with a pair carried from third place, four top items go into the correction", async () => {
  useFakePolling();
  const carried = correctionItem(4, "Prices changed", {});
  const items = [ITEM_HIRED, ITEM_TESTED, ITEM_LATE, carried];
  visitScreen({ ...SCREEN_IN_08, correction: { working: 4, items, watch: [] } });
  const { unmount } = render(<SharedScreen token="tok" />);

  const rail = await shown(() => screen.getByRole("complementary", { name: "Corrections in order" }));
  expect(rail).toHaveTextContent("The lead and three more");
  expect(within(rail).getAllByRole("listitem")).toHaveLength(4);
  unmount();

  visit("/press-days/7/");
  consoleApi(correcting(items));
  render(<PressDayConsole id={7} />);
  const panel = await shown(() => screen.getByRole("complementary", { name: "Before we go to print" }));
  expect(panel).toHaveTextContent("/4 top items complete");
});
