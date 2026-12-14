import { render, screen, waitFor, within } from "@testing-library/react";

import type { Correction, Round, ScreenPiece } from "./api";
import { SharedScreen } from "./SharedScreen";
import { NOTES_DELETED, phase, roomScreenApi, SCREEN_ROOM, stubApi, useFakePolling, wait } from "./testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

const RATE_PRIVATELY = "Then rate your confidence privately. Only the room total is ever shown.";
test("phase 02 shows the masthead's date, the join code, the story and the count", async () => {
  roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Press day · Before we start · Thursday, April 1, 2027")).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("3 here")).toBeInTheDocument();
  expect(screen.getByText(RATE_PRIVATELY)).toBeInTheDocument();
});

test.each(["05"])("in %s the masthead doesn't say before we start", async (code) => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase(code), seconds_left: 300 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Thursday, April 1, 2027")).toBeInTheDocument();
  expect(screen.queryByText(/Before we start ·/)).not.toBeInTheDocument();
});

test("the edition date is the same day wherever the screen's browser is", async () => {
  // West of UTC, midnight UTC on April 1 is still March 31.
  vi.stubEnv("TZ", "America/Los_Angeles");
  roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Press day · Before we start · Thursday, April 1, 2027")).toBeInTheDocument();
});

test("the screen asks only for its own state, which carries no names", async () => {
  const { calls } = roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);
  await screen.findByText("ABC234");

  expect(new Set(calls.map((c) => c.url))).toEqual(new Set(["/api/screen/tok/"]));
});

test("an unknown screen link says there's no press day there, and stops asking", async () => {
  useFakePolling();
  const { calls } = roomScreenApi(null);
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
  const { server } = roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);
  await wait(0);
  expect(screen.getByText("ABC234")).toBeInTheDocument();

  server.state = { ...SCREEN_ROOM, phase: phase("08"), correction: CORRECTING };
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
    roomScreenApi({ ...SCREEN_ROOM, phase: phase(code), seconds_left: 120, round: SHARING });
    render(<SharedScreen token="tok" />);

    const join = await screen.findByRole("complementary", { name: "Join" });
    expect(within(join).getByText("ABC234")).toBeInTheDocument();
    expect(screen.getAllByRole("complementary", { name: "Join" })).toHaveLength(1);
    expect(screen.queryByRole("img", { name: "QR code to join on your phone" })).not.toBeInTheDocument();
    expect(screen.queryByText(`${window.location.host}/join`)).not.toBeInTheDocument();
  },
);

test("after 02 the join block leaves out 02's hint and count", async () => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("03") });
  render(<SharedScreen token="tok" />);

  await screen.findByRole("complementary", { name: "Join" });
  expect(screen.queryByText("Open this screen from the console's public link")).not.toBeInTheDocument();
  expect(screen.queryByText("3 here")).not.toBeInTheDocument();
});

test("in 05 the join block sits beside the speaker", async () => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("05"), round: SHARING });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("region", { name: "Speaking: Ben" })).toBeInTheDocument();
  expect(within(screen.getByRole("complementary", { name: "Join" })).getByText("ABC234")).toBeInTheDocument();
});

test("in 10, where a new name can't join, the screen shows no join code", async () => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("10") });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("heading", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
  expect(screen.queryByRole("complementary", { name: "Join" })).not.toBeInTheDocument();
});

test("after 5 seconds of failed requests the screen says it lost its connection, until one succeeds", async () => {
  useFakePolling();
  const { server } = roomScreenApi(SCREEN_ROOM);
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
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("03") });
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

test.each([
  ["02", /Thursday, April 1, 2027$/],
  ["04", "Off the record · Launch in April fails"],
])("in %s the screen has none of 03's lines", async (code, masthead) => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase(code), seconds_left: 300 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText(masthead)).toBeInTheDocument();
  expect(screen.queryByText(/Printed in advance/)).not.toBeInTheDocument();
  expect(screen.queryByText("Put them together today.")).not.toBeInTheDocument();
  expect(screen.queryByText("Now · off the record")).not.toBeInTheDocument();
  expect(screen.queryByText(THEN_ON_THE_RECORD)).not.toBeInTheDocument();
  expect(screen.queryByText("Writing opens on your phone")).not.toBeInTheDocument();
});

test("in 04 the masthead names the phase and the failure in place of the date", async () => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("04"), seconds_left: 300, notes_so_far: 0 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Off the record · Launch in April fails")).toBeInTheDocument();
  expect(screen.queryByText(/April 1, 2027/)).not.toBeInTheDocument();
});

test("the tab names the screen and the decision once the state loads, and nothing else", async () => {
  useFakePolling();
  const { server } = roomScreenApi({ ...SCREEN_ROOM, decision_name: "Q3 pricing" });
  render(<SharedScreen token="tok" />);
  expect(document.title).toBe("Premortem Panel");
  await wait(0);
  expect(document.title).toBe("Screen · Q3 pricing");

  server.state = { ...SCREEN_ROOM, decision_name: "Q3 pricing", phase: phase("04"), seconds_left: 300, here: 5, join_code: "XYZ789" };
  await wait(1000);
  expect(screen.getByText("Off the record")).toBeInTheDocument();
  expect(document.title).toBe("Screen · Q3 pricing");
});

test("a screen with no press day keeps the tab's own title", async () => {
  roomScreenApi(null);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("There's no press day here.")).toBeInTheDocument();
  await waitFor(() => expect(document.title).toBe("Premortem Panel"));
});

test.each([
  ["07", "Choosing the lead"],
  ["08", "The correction"],
])("in %s with nothing to draw yet the screen shows the phase's name", async (code, name) => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase(code) });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("heading", { name })).toBeInTheDocument();
  expect(screen.getByText(`Phase ${code}`)).toBeInTheDocument();
});
