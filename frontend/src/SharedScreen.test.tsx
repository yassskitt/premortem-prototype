import { render, screen } from "@testing-library/react";

import type { ScreenState } from "./api";
import { SharedScreen } from "./SharedScreen";
import { phase, stubApi, useFakePolling, wait } from "./testApi";

const ROOM: ScreenState = {
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  join_code: "ABC234",
  phase: phase("02"),
  seconds_left: null,
  here: 3,
};

function screenApi(state: ScreenState | null) {
  const server = { state };
  const calls = stubApi({
    "GET /api/screen/tok/": () =>
      server.state ? Response.json(server.state) : Response.json({ error: "No press day here." }, { status: 404 }),
  });
  return { server, calls };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("phase 02 shows the masthead's date, the join code, the story and the count", async () => {
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("3 here")).toBeInTheDocument();
});

test("the edition date is the same day wherever the screen's browser is", async () => {
  // West of UTC, midnight UTC on April 1 is still March 31.
  vi.stubEnv("TZ", "America/Los_Angeles");
  screenApi(ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Thursday, April 1, 2027")).toBeInTheDocument();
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

test("the screen follows an advance within a second", async () => {
  useFakePolling();
  const { server } = screenApi(ROOM);
  render(<SharedScreen token="tok" />);
  await wait(0);
  expect(screen.getByText("ABC234")).toBeInTheDocument();

  server.state = { ...ROOM, phase: phase("05") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "On the record" })).toBeInTheDocument();
  expect(screen.getByText("Phase 05")).toBeInTheDocument();
  expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
});

test("in 03 the screen shows the masthead, the date and the failure headline", async () => {
  screenApi({ ...ROOM, phase: phase("03") });
  render(<SharedScreen token="tok" />);

  const headline = await screen.findByRole("heading", { name: "Launch in April fails" });
  expect(headline).toHaveClass("failure-headline");
  expect(screen.getByText("The Advance Edition")).toBeInTheDocument();
  expect(screen.getByText("Thursday, April 1, 2027")).toBeInTheDocument();
});

test("in 04 the screen counts down and says alone, in silence", async () => {
  useFakePolling();
  const { server } = screenApi({ ...ROOM, phase: phase("04"), seconds_left: 300 });
  render(<SharedScreen token="tok" />);
  await wait(0);

  expect(screen.getByRole("heading", { name: "Alone, in silence" })).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("5:00");

  server.state = { ...ROOM, phase: phase("04"), seconds_left: 59 };
  await wait(1000);

  expect(screen.getByLabelText("Time left")).toHaveTextContent("0:59");
});
