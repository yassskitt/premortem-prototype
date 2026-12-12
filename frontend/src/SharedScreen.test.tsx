import { render, screen, waitFor, within } from "@testing-library/react";

import type { Correction, Round, ScreenPiece, ScreenState } from "./api";
import { SharedScreen } from "./SharedScreen";
import { phase, stubApi, useFakePolling, wait } from "./testApi";

const ROOM: ScreenState = {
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

function screenApi(state: ScreenState | null) {
  const server = { state };
  const calls = stubApi({
    "GET /api/screen/tok/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "No press day here." }, { status: 404 }),
  });
  return { server, calls };
}

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const RATE_PRIVATELY = "Then rate your confidence privately. Only the room total is ever shown.";
const NOTES_DELETED = "Unshared notes are deleted after the sharing round. Only the count is kept.";

test("phase 02 shows the masthead's date, the join code, the story and the count", async () => {
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Press day · Before we start · Thursday, April 1, 2027")).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("3 here")).toBeInTheDocument();
  expect(screen.getByText(RATE_PRIVATELY)).toBeInTheDocument();
});

test("in 02 the join column says how joining works, with no account", async () => {
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  const join = await screen.findByRole("complementary", { name: "Join" });
  expect(within(join).getByText("Join on your phone")).toBeInTheDocument();
  expect(within(join).queryByText("Join with code")).not.toBeInTheDocument();
  expect(within(join).getByText("No account. Just your name and email.")).toBeInTheDocument();
});

test("in 02 the screen shows what success looks like under the story, when there is one", async () => {
  screenApi({ ...ROOM, success: "Every checkout on the new provider by March." });
  render(<SharedScreen token="tok" />);

  const success = await screen.findByText("Every checkout on the new provider by March.");
  const kicker = screen.getByText("Success looks like");
  expect(kicker).toHaveClass("ae-kicker-dim");
  const story = screen.getByText("We ship on the first.");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the screen shows neither the kicker nor a line", async () => {
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test.each(["05"])("in %s the masthead doesn't say before we start", async (code) => {
  screenApi({ ...ROOM, phase: phase(code), seconds_left: 300 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Thursday, April 1, 2027")).toBeInTheDocument();
  expect(screen.queryByText(/Before we start ·/)).not.toBeInTheDocument();
});

test.each([
  [132, "0:48", 132 / 180],
  [220, "0:00", 1],
])("in 02 the screen's large clock shows time left, stopping at 0:00 (%i s spent)", async (spent, shown, bar) => {
  screenApi({ ...ROOM, phase_clock: { budget_seconds: 180, elapsed_seconds: spent } });
  render(<SharedScreen token="tok" />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent(shown);
  expect(timer).toHaveClass("ae-timer-lg");
  expect(timer).not.toHaveClass("ae-timer-over");
  const fill = timer.querySelector<HTMLElement>(".ae-timer-bar > span")!;
  expect(parseFloat(fill.style.width)).toBeCloseTo(bar * 100);
});

test("the edition date is the same day wherever the screen's browser is", async () => {
  // West of UTC, midnight UTC on April 1 is still March 31.
  vi.stubEnv("TZ", "America/Los_Angeles");
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Press day · Before we start · Thursday, April 1, 2027")).toBeInTheDocument();
});

test("the screen asks only for its own state, which carries no names", async () => {
  const { calls } = screenApi(ROOM);
  render(<SharedScreen token="tok" />);
  await screen.findByText("ABC234");

  expect(new Set(calls.map((c) => c.url))).toEqual(new Set(["/api/screen/tok/"]));
});

test("an unknown screen link says there's no press day there, and stops asking", async () => {
  useFakePolling();
  const { calls } = screenApi(null);
  render(<SharedScreen token="tok" />);
  await wait(0);

  expect(screen.getByRole("heading", { name: "There's no press day here." })).toBeInTheDocument();
  await wait(2000);
  expect(calls).toHaveLength(1);
});

const CORRECTING: Correction = {
  working: 1,
  items: [{ id: 1, title: "We hired late", pieces: [], fix: "", accepted: false, owner: "", sign: "", missing: ["fix", "owner", "sign"] }],
};

test("the screen follows an advance within a second", async () => {
  useFakePolling();
  const { server } = screenApi(ROOM);
  render(<SharedScreen token="tok" />);
  await wait(0);
  expect(screen.getByText("ABC234")).toBeInTheDocument();

  server.state = { ...ROOM, phase: phase("08"), correction: CORRECTING };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "We hired late" })).toBeInTheDocument();
  expect(screen.queryByText("We ship on the first.")).not.toBeInTheDocument();
  expect(within(screen.getByRole("complementary", { name: "Join" })).getByText("ABC234")).toBeInTheDocument();
});

const SHARING: Round<ScreenPiece> = {
  order: [{ id: 2, name: "Ben", owner: false }],
  speaker: { id: 2, name: "Ben" },
  pass: 1,
  turn: 4,
  chosen: false,
  piece: null,
  over: false,
  pieces: [],
};

test.each(["02", "03", "04", "05", "07", "08"])(
  "in %s the screen shows the join code in one block, without a QR or address on the laptop",
  async (code) => {
    screenApi({ ...ROOM, phase: phase(code), seconds_left: 120, round: SHARING });
    render(<SharedScreen token="tok" />);

    const join = await screen.findByRole("complementary", { name: "Join" });
    expect(within(join).getByText("ABC234")).toBeInTheDocument();
    expect(screen.getAllByRole("complementary", { name: "Join" })).toHaveLength(1);
    expect(screen.queryByRole("img", { name: "QR code to join on your phone" })).not.toBeInTheDocument();
    expect(screen.queryByText(`${window.location.host}/join`)).not.toBeInTheDocument();
  },
);

test("after 02 the join block leaves out 02's hint and count", async () => {
  screenApi({ ...ROOM, phase: phase("03") });
  render(<SharedScreen token="tok" />);

  await screen.findByRole("complementary", { name: "Join" });
  expect(screen.queryByText("Open this screen from the console's public link")).not.toBeInTheDocument();
  expect(screen.queryByText("3 here")).not.toBeInTheDocument();
});

test("in 05 the join block sits beside the speaker", async () => {
  screenApi({ ...ROOM, phase: phase("05"), round: SHARING });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("region", { name: "Speaking: Ben" })).toBeInTheDocument();
  expect(within(screen.getByRole("complementary", { name: "Join" })).getByText("ABC234")).toBeInTheDocument();
});

test("in 10, where a new name can't join, the screen shows no join code", async () => {
  screenApi({ ...ROOM, phase: phase("10") });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("heading", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
  expect(screen.queryByRole("complementary", { name: "Join" })).not.toBeInTheDocument();
});

test("on the laptop the screen shows the code but no QR, and says where to open it", async () => {
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(window.location.hostname).toBe("localhost");
  expect(screen.queryByRole("img", { name: "QR code to join on your phone" })).not.toBeInTheDocument();
  expect(screen.getByText("Open this screen from the console's public link")).toBeInTheDocument();
});

test("after 5 seconds of failed requests the screen says it lost its connection, until one succeeds", async () => {
  useFakePolling();
  const { server } = screenApi(ROOM);
  render(<SharedScreen token="tok" />);
  await wait(0);

  stubApi({ "GET /api/screen/tok/": () => Promise.reject(new TypeError("Failed to fetch")) });
  await wait(4000);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  await wait(1500);
  expect(screen.getByRole("alert")).toHaveTextContent(
    "Lost connection. Reopen this screen from the console's public link.",
  );
  // Still asking, so it recovers on its own.
  expect(screen.getByText("ABC234")).toBeInTheDocument();

  stubApi({ "GET /api/screen/tok/": () => Response.json(server.state) });
  await wait(1000);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

const THEN_ON_THE_RECORD = `Notes stay on your phone. On your turn, you choose what to share. ${NOTES_DELETED}`;

test("in 03 the screen shows the headline, what happens now and then, and the writing time", async () => {
  screenApi({ ...ROOM, phase: phase("03") });
  render(<SharedScreen token="tok" />);

  const headline = await screen.findByRole("heading", { name: "Launch in April fails" });
  expect(headline).toHaveClass("ae-headline-text");
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Press day · Printed in advance for Thursday, April 1, 2027")).toBeInTheDocument();
  const line = document.querySelector(".ae-headline-line");
  expect(line).toHaveTextContent(
    /^It's April\. It failed\. Each of you may hold a piece of why\. Put them together today\.$/,
  );
  expect(within(line as HTMLElement).getByText("Put them together today.")).toHaveClass("accent");
  expect(screen.getByText("Now · off the record")).toBeInTheDocument();
  expect(screen.getByText("Alone, in silence, write every reason it failed.")).toBeInTheDocument();
  expect(screen.getByText("Then · on the record")).toBeInTheDocument();
  expect(screen.getByText(THEN_ON_THE_RECORD)).toBeInTheDocument();
  const time = screen.getByRole("region", { name: "Time" });
  expect(time).toHaveTextContent(/^Time5:00Writing opens on your phone$/);
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  expect(document.querySelector(".ae-btn-primary")).toBeNull();
  expect(screen.queryByText(RATE_PRIVATELY)).not.toBeInTheDocument();
});

test("in 03 the screen's writing time is the server's, not a fixed five minutes", async () => {
  screenApi({ ...ROOM, phase: phase("03"), writing_seconds: 90 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("region", { name: "Time" })).toHaveTextContent("1:30");
});

test.each([
  ["02", /Thursday, April 1, 2027$/],
  ["04", "Off the record · Launch in April fails"],
])("in %s the screen has none of 03's lines", async (code, masthead) => {
  screenApi({ ...ROOM, phase: phase(code), seconds_left: 300 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText(masthead)).toBeInTheDocument();
  expect(screen.queryByText(/Printed in advance/)).not.toBeInTheDocument();
  expect(screen.queryByText("Put them together today.")).not.toBeInTheDocument();
  expect(screen.queryByText("Now · off the record")).not.toBeInTheDocument();
  expect(screen.queryByText(THEN_ON_THE_RECORD)).not.toBeInTheDocument();
  expect(screen.queryByText("Writing opens on your phone")).not.toBeInTheDocument();
});

test("in 04 the screen counts down and says alone, in silence", async () => {
  useFakePolling();
  const { server } = screenApi({ ...ROOM, phase: phase("04"), seconds_left: 300 });
  render(<SharedScreen token="tok" />);
  await wait(0);

  expect(screen.getByRole("heading", { name: "Alone, in silence" })).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("5:00");
  expect(screen.getByText("Alone, in silence. Only you can see your notes.")).toBeInTheDocument();
  expect(screen.queryByText(NOTES_DELETED)).not.toBeInTheDocument();

  server.state = { ...ROOM, phase: phase("04"), seconds_left: 59 };
  await wait(1000);

  expect(screen.getByLabelText("Time left")).toHaveTextContent("0:59");
});

test("in 04 the masthead names the phase and the failure in place of the date", async () => {
  screenApi({ ...ROOM, phase: phase("04"), seconds_left: 300, notes_so_far: 0 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Off the record · Launch in April fails")).toBeInTheDocument();
  expect(screen.queryByText(/April 1, 2027/)).not.toBeInTheDocument();
});

const WRITING: ScreenState = { ...ROOM, phase: phase("04"), seconds_left: 151, notes_so_far: 4 };

test("before the prompt the screen shows the two parts of writing time and no prompt", async () => {
  screenApi(WRITING);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Time left")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 2:30")).toBeInTheDocument();
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
  expect(screen.queryByText(/Something we could change/)).not.toBeInTheDocument();
});

test("from the prompt on the screen gives it a column and ticks the open part", async () => {
  screenApi({ ...WRITING, seconds_left: 150 });
  render(<SharedScreen token="tok" />);

  const prompt = await screen.findByRole("region", { name: "New prompt" });
  expect(prompt).toHaveTextContent("New prompt");
  expect(within(prompt).getByRole("heading")).toHaveTextContent(
    "Name something we did, or didn't do, that led here.",
  );
  expect(within(prompt).getByText("we").tagName).toBe("EM");
  expect(prompt).toHaveTextContent("Not the market. Not luck. Something we could change.");
  expect(screen.getByText("Open · 2:30 ✓")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 2:30")).toBeInTheDocument();
});

test("the screen's bar fills each part in ink as its time passes", async () => {
  screenApi({ ...WRITING, seconds_left: 100 });
  render(<SharedScreen token="tok" />);

  await screen.findByText("Open · 2:30 ✓");
  const fills = [...document.querySelectorAll<HTMLElement>(".ae-writing-track > span")];
  expect(fills.map((fill) => fill.style.width)).toEqual(["100%", "33.3333%"]);
});

test("when writing time ends both parts of the screen's bar are ticked", async () => {
  screenApi({ ...WRITING, seconds_left: 0 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Prompt · 2:30 ✓")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30 ✓")).toBeInTheDocument();
});

test("the screen's bar takes its parts from the server's times", async () => {
  screenApi({ ...WRITING, writing_seconds: 90, prompt_at_seconds_left: 45, seconds_left: 60 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Open · 0:45")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 0:45")).toBeInTheDocument();
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
});

test("in 04 the screen's footer counts the room's notes so far", async () => {
  useFakePolling();
  const { server } = screenApi(WRITING);
  render(<SharedScreen token="tok" />);
  await wait(0);

  const footer = screen.getByText(/notes written so far/).closest("footer")!;
  expect(footer).toHaveTextContent("4 notes written so far");
  expect(footer).toHaveTextContent("Alone, in silence. Only you can see your notes.");

  server.state = { ...WRITING, notes_so_far: 27 };
  await wait(1000);
  expect(footer).toHaveTextContent("27 notes written so far");
});

test("the tab names the screen and the decision once the state loads, and nothing else", async () => {
  useFakePolling();
  const { server } = screenApi({ ...ROOM, decision_name: "Q3 pricing" });
  render(<SharedScreen token="tok" />);
  expect(document.title).toBe("Premortem Panel");
  await wait(0);
  expect(document.title).toBe("Screen · Q3 pricing");

  server.state = { ...ROOM, decision_name: "Q3 pricing", phase: phase("04"), seconds_left: 300, here: 5, join_code: "XYZ789" };
  await wait(1000);
  expect(screen.getByText("Off the record")).toBeInTheDocument();
  expect(document.title).toBe("Screen · Q3 pricing");
});

test("a screen with no press day keeps the tab's own title", async () => {
  screenApi(null);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("There's no press day here.")).toBeInTheDocument();
  await waitFor(() => expect(document.title).toBe("Premortem Panel"));
});
