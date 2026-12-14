import { render, screen, within } from "@testing-library/react";

import type { ScreenState } from "../../api";
import { SharedScreen } from "../../SharedScreen";
import { NOTES_DELETED, phase, roomScreenApi, SCREEN_ROOM, useFakePolling, wait } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 04 the screen counts down and says alone, in silence", async () => {
  useFakePolling();
  const { server } = roomScreenApi({ ...SCREEN_ROOM, phase: phase("04"), seconds_left: 300 });
  render(<SharedScreen token="tok" />);
  await wait(0);

  expect(screen.getByRole("heading", { name: "Alone, in silence" })).toBeInTheDocument();
  expect(screen.getByLabelText("Time left")).toHaveTextContent("5:00");
  expect(screen.getByText("Alone, in silence. Only you can see your notes.")).toBeInTheDocument();
  expect(screen.queryByText(NOTES_DELETED)).not.toBeInTheDocument();

  server.state = { ...SCREEN_ROOM, phase: phase("04"), seconds_left: 59 };
  await wait(1000);

  expect(screen.getByLabelText("Time left")).toHaveTextContent("0:59");
});

const WRITING: ScreenState = { ...SCREEN_ROOM, phase: phase("04"), seconds_left: 151, notes_so_far: 4 };

test("before the prompt the screen shows the two parts of writing time and no prompt", async () => {
  roomScreenApi(WRITING);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Time left")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 2:30")).toBeInTheDocument();
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
  expect(screen.queryByText(/Something we could change/)).not.toBeInTheDocument();
});

test("from the prompt on the screen gives it a column and ticks the open part", async () => {
  roomScreenApi({ ...WRITING, seconds_left: 150 });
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
  roomScreenApi({ ...WRITING, seconds_left: 100 });
  render(<SharedScreen token="tok" />);

  await screen.findByText("Open · 2:30 ✓");
  const fills = [...document.querySelectorAll<HTMLElement>(".ae-writing-track > span")];
  expect(fills.map((fill) => fill.style.width)).toEqual(["100%", "33.3333%"]);
});

test("when writing time ends both parts of the screen's bar are ticked", async () => {
  roomScreenApi({ ...WRITING, seconds_left: 0 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Prompt · 2:30 ✓")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30 ✓")).toBeInTheDocument();
});

test("the screen's bar takes its parts from the server's times", async () => {
  roomScreenApi({ ...WRITING, writing_seconds: 90, prompt_at_seconds_left: 45, seconds_left: 60 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("Open · 0:45")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 0:45")).toBeInTheDocument();
  expect(screen.queryByText("New prompt")).not.toBeInTheDocument();
});

test("in 04 the screen's footer counts the room's notes so far", async () => {
  useFakePolling();
  const { server } = roomScreenApi(WRITING);
  render(<SharedScreen token="tok" />);
  await wait(0);

  const footer = screen.getByText(/notes written so far/).closest("footer")!;
  expect(footer).toHaveTextContent("4 notes written so far");
  expect(footer).toHaveTextContent("Alone, in silence. Only you can see your notes.");

  server.state = { ...WRITING, notes_so_far: 27 };
  await wait(1000);
  expect(footer).toHaveTextContent("27 notes written so far");
});
