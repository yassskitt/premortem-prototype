import { render, screen } from "@testing-library/react";

import { PressDayConsole } from "../../Console";
import { BEFORE_WE_START_SCRIPT, CONSOLE_ANA, CONSOLE_BEN, consoleServer, phase } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 02 the console shows what success looks like between the story and the script", async () => {
  consoleServer({ success: "Every checkout on the new provider by March." });
  render(<PressDayConsole id={7} />);

  const success = await screen.findByText("Every checkout on the new provider by March.");
  const kicker = screen.getByText("Success looks like");
  const story = screen.getByText("We ship on the first.");
  const script = screen.getByLabelText("Read aloud");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(success.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the console shows no kicker for it", async () => {
  consoleServer();
  render(<PressDayConsole id={7} />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test("in 02 the console has the script to read aloud, under the story", async () => {
  consoleServer({ phase_clock: { budget_seconds: 180, elapsed_seconds: 0 } });
  render(<PressDayConsole id={7} />);

  const script = await screen.findByLabelText("Read aloud");
  expect(script).toHaveClass("ae-paper", "read-aloud");
  const lines = Array.from(script.querySelectorAll("p")).map((p) => p.textContent);
  expect(lines).toEqual(["SayRead aloud · stay neutral", `“${BEFORE_WE_START_SCRIPT}”`]);
  const story = screen.getByText("We ship on the first.");
  expect(story.compareDocumentPosition(script) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 the console's clock shows time left against the budget, and the time spent", async () => {
  consoleServer({ phase_clock: { budget_seconds: 180, elapsed_seconds: 132 } });
  render(<PressDayConsole id={7} />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent("0:48");
  expect(screen.getByText("budget 3:00")).toBeInTheDocument();
  expect(screen.getByText("2:12 elapsed")).toBeInTheDocument();
});

test("past 02's budget the console's clock shows the overrun in accent", async () => {
  consoleServer({ phase_clock: { budget_seconds: 180, elapsed_seconds: 220 } });
  render(<PressDayConsole id={7} />);

  const timer = await screen.findByRole("timer", { name: "Over budget" });
  expect(timer).toHaveTextContent("+0:40");
  expect(timer).toHaveClass("ae-timer-over");
  expect(screen.getByText("3:40 elapsed")).toBeInTheDocument();
});

test("in 02 there is no Hold once everyone who can has sealed", async () => {
  consoleServer({ here: 2, contributors: [CONSOLE_ANA, CONSOLE_BEN] });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("button", { name: "Show the headline" });
  expect(screen.queryByText(/Moving on now marks/)).not.toBeInTheDocument();
});

test("after 02 the console shows no Hold for someone who never sealed", async () => {
  consoleServer({ phase: phase("03"), here: 1, contributors: [{ ...CONSOLE_ANA, confidence_sealed: false }] });
  render(<PressDayConsole id={7} />);

  await screen.findByRole("heading", { name: "The headline" });
  expect(screen.queryByText(/Moving on now marks/)).not.toBeInTheDocument();
});
