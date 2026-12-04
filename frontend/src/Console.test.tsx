import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import type { ConsoleState } from "./api";
import { PressDayConsole } from "./Console";
import { consoleData, phase, stubApi, useFakePolling, wait } from "./testApi";

const ANA = { id: 1, name: "Ana", joined_late: false, late_acknowledged: false };
const BEN = { id: 2, name: "Ben", joined_late: true, late_acknowledged: false };

/** A server holding one press day; tests change `server.state` to stand for other people. */
function consoleApi(initial: Partial<ConsoleState> = {}) {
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
    "POST /api/press-days/7/contributors/2/acknowledge/": () => {
      const contributors = server.state.contributors.map((c) => (c.id === 2 ? { ...c, late_acknowledged: true } : c));
      server.state = { ...server.state, contributors };
      return Response.json(server.state);
    },
  });
  return { server, calls };
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("phase 02 shows the track, the code, the screen link, the room and one accent action", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  const { container } = render(<PressDayConsole id={7} />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  const track = screen.getByRole("list", { name: "Phases" });
  expect(within(track).getByText("01 Prep · skipped")).toBeInTheDocument();
  expect(within(track).getByText("02 Before we start")).toHaveAttribute("aria-current", "step");
  expect(screen.getByRole("link", { name: "Open the shared screen" })).toHaveAttribute("href", "/screen/tok/");
  expect(screen.getByText("We ship on the first.")).toBeInTheDocument();
  expect(screen.getByText("2 here")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Remove Ana" })).toBeInTheDocument();
  expect(container.querySelectorAll(".pill-primary")).toHaveLength(1);
  expect(screen.getByRole("button", { name: "Advance to 03 The headline" })).toHaveClass("pill-primary");
});

test("advancing sends the phase on screen and shows the next one", async () => {
  const { calls } = consoleApi();
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Advance to 03 The headline" }));

  expect(await screen.findByRole("heading", { name: "The headline" })).toBeInTheDocument();
  expect(screen.getByText("Phase 03")).toBeInTheDocument();
  expect(calls.find((c) => c.url === "/api/press-days/7/advance/")?.body).toEqual({ phase: "02" });
  expect(screen.queryByText("ABC234")).not.toBeInTheDocument();
});

test("an advance the server refuses shows why", async () => {
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  const button = await screen.findByRole("button", { name: "Advance to 03 The headline" });

  server.state = { ...server.state, phase: phase("03") };
  await userEvent.click(button);

  expect(await screen.findByRole("alert")).toHaveTextContent("the press day has already moved on");
});

test("the last phase has nothing to advance to", async () => {
  consoleApi({ phase: phase("10") });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByRole("heading", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Advance/ })).not.toBeInTheDocument();
});

test("removing someone takes them out of the room", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Remove Ana" }));

  expect(await screen.findByText("1 here")).toBeInTheDocument();
  expect(screen.queryByText("Ana")).not.toBeInTheDocument();
});

test("a late join is a Hold until acknowledged, then Ack'd", async () => {
  consoleApi({ here: 2, contributors: [ANA, BEN] });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("Hold")).toHaveClass("chip-hold");
  expect(screen.getByText(/L1 · Ben · Joined late/)).toBeInTheDocument();
  expect(screen.queryByText(/Ana · Joined late/)).not.toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Acknowledge" }));

  expect(await screen.findByText("Ack'd")).toHaveClass("chip-ackd");
  expect(screen.queryByRole("button", { name: "Acknowledge" })).not.toBeInTheDocument();
});

test("the console shows another tab's advance within a second", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.getByRole("heading", { name: "Before we start" })).toBeInTheDocument();

  server.state = { ...server.state, phase: phase("03") };
  await wait(1000);

  expect(screen.getByRole("heading", { name: "The headline" })).toBeInTheDocument();
});

test("a refresh that fails says so instead of showing an old state as current", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();

  // Signed out in another tab.
  stubApi({ "GET /api/press-days/7/": () => Response.json({ error: "sign in first" }, { status: 401 }) });
  server.state = { ...server.state, phase: phase("03") };
  await wait(1000);

  expect(screen.getByRole("alert")).toHaveTextContent("sign in first");
});

test("the console shows a new joiner within a second", async () => {
  useFakePolling();
  const { server } = consoleApi();
  render(<PressDayConsole id={7} />);
  await wait(0);
  expect(screen.getByText("0 here")).toBeInTheDocument();

  server.state = { ...server.state, here: 1, contributors: [ANA] };
  await wait(1000);

  expect(screen.getByText("1 here")).toBeInTheDocument();
  expect(screen.getByText("Ana")).toBeInTheDocument();
});
