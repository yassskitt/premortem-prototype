import { render, screen, within } from "@testing-library/react";

import { PressDayConsole } from "../../Console";
import { CONSOLE_ANA, CONSOLE_BEN, CONSOLE_WRITING, consoleServer, COUNTS_ONLY, REPLIES_LOCKED, useFakePolling, wait } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

function noteCounts(): string[] {
  const list = screen.getByRole("list", { name: "Contributors · notes so far" });
  return within(list)
    .getAllByRole("listitem")
    .map((li) => li.textContent ?? "");
}

function pips(name: string): string[] {
  const row = within(screen.getByRole("list", { name: "Contributors · notes so far" }))
    .getByText(name)
    .closest("li")!;
  return [...row.querySelectorAll(".pip")].map((pip) => pip.className.replace("pip ", ""));
}

test("in 04 before the prompt the console shows the time in two parts and each person's count", async () => {
  consoleServer(CONSOLE_WRITING);
  render(<PressDayConsole id={7} />);

  expect(await screen.findByLabelText("Time left")).toHaveTextContent("2:31");
  expect(screen.getByText("left · 2:29 of 5:00")).toBeInTheDocument();
  expect(screen.getByText("Open · 2:30")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 2:30")).toBeInTheDocument();
  expect(screen.getByText("0:00")).toBeInTheDocument();
  expect(screen.getByText("5:00")).toBeInTheDocument();
  expect(screen.queryByText(/prompt sent/)).not.toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana3", "Ben0"]);
  expect(pips("Ana")).toEqual(["pip-before", "pip-before", "pip-before"]);
  expect(pips("Ben")).toEqual([]);
  expect(screen.getByText("Before the prompt")).toBeInTheDocument();
  expect(screen.getByText("Since “what did we do”")).toBeInTheDocument();
  expect(screen.getByText(COUNTS_ONLY)).toBeInTheDocument();
  expect(screen.getByText(REPLIES_LOCKED)).toBeInTheDocument();
  expect(screen.queryByText("Prompt live")).not.toBeInTheDocument();
  expect(screen.queryByText("On phones now")).not.toBeInTheDocument();
  expect(screen.queryByText(/since prompt/)).not.toBeInTheDocument();
});

test("from the prompt on the console says it is live, what the phones show and who wrote since", async () => {
  useFakePolling();
  const { server } = consoleServer(CONSOLE_WRITING);
  render(<PressDayConsole id={7} />);
  await wait(0);

  server.state = {
    ...server.state,
    seconds_left: 150,
    contributors: [
      { ...CONSOLE_ANA, notes: 3, notes_since_prompt: 1 },
      { ...CONSOLE_BEN, notes: 2, notes_since_prompt: 0 },
    ],
  };
  await wait(1000);

  expect(screen.getByText("Prompt live")).toHaveClass("ae-chip-role");
  const box = screen.getByLabelText("On phones now");
  expect(box).toHaveTextContent("On phones now“Name something we did, or didn't do, that caused this.”");
  expect(within(box).getByText("we").tagName).toBe("EM");
  expect(screen.getByText("2:30 prompt sent ✓")).toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana3 · +1 since prompt", "Ben2 · none since prompt"]);
  expect(pips("Ana")).toEqual(["pip-before", "pip-before", "pip-since"]);
  expect(pips("Ben")).toEqual(["pip-before", "pip-before"]);
  expect(screen.queryByText("Read the prompt aloud")).not.toBeInTheDocument();
});

test("the console's two parts of writing time are the server's", async () => {
  consoleServer({ ...CONSOLE_WRITING, writing_seconds: 90, prompt_at_seconds_left: 45, seconds_left: 45 });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("Open · 0:45")).toBeInTheDocument();
  expect(screen.getByText("Prompt · 0:45")).toBeInTheDocument();
  expect(screen.getByText("0:45 prompt sent ✓")).toBeInTheDocument();
  expect(screen.getByText("left · 0:45 of 1:30")).toBeInTheDocument();
  expect(screen.getByText("1:30")).toBeInTheDocument();
});

test("when writing time is over the prompt is no longer live but its box and counts stay", async () => {
  consoleServer({ ...CONSOLE_WRITING, seconds_left: 0, contributors: [{ ...CONSOLE_ANA, notes: 2, notes_since_prompt: 2 }] });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByLabelText("On phones now")).toBeInTheDocument();
  expect(screen.queryByText("Prompt live")).not.toBeInTheDocument();
  expect(screen.getByText("left · 5:00 of 5:00")).toBeInTheDocument();
  expect(noteCounts()).toEqual(["Ana2 · +2 since prompt"]);
});
