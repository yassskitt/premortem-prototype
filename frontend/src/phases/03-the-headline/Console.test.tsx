import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PressDayConsole } from "../../Console";
import { consoleServer, COUNTS_ONLY, CUE, phase, REPLIES_LOCKED, VALUES_SEALED, WHO_NOT_WHAT } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 03 the console has the read-aloud script, with its pauses, in order", async () => {
  consoleServer({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  const script = await screen.findByLabelText("Read aloud");
  expect(script).toHaveClass("ae-paper");
  expect(within(script).getByText("Launch in April fails").closest(".ae-headline")).toHaveClass("ae-headline-sm");
  const lines = Array.from(script.querySelectorAll("p")).map((p) => p.textContent);
  expect(lines).toEqual([
    "The Advance EditionThursday, April 1, 2027",
    "It's April 1, 2027.",
    "‖ Pause",
    "Launch in April fails",
    "Each of you may hold a piece of why.",
    "‖ Pause · let it land",
    "Alone, in silence, write every reason it failed.",
  ]);
  for (const rule of [VALUES_SEALED, WHO_NOT_WHAT, COUNTS_ONLY, REPLIES_LOCKED]) {
    expect(screen.queryByText(rule)).not.toBeInTheDocument();
  }
});

test("in 03 the console cues how to state it, and what to say and avoid", async () => {
  consoleServer({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  const cue = await screen.findByText(CUE, { exact: false });
  expect(cue).toHaveTextContent(`Cue ${CUE}`);
  expect(within(cue).getByText("Cue")).toHaveClass("ae-chip");
  const frame = screen.getByRole("region", { name: "Hold the frame" });
  expect(within(frame).getByRole("heading", { name: "Hold the frame" })).toBeInTheDocument();
  expect(within(frame).getByText("Softening the frame is the first mistake Klein names")).toBeInTheDocument();
  const say = within(frame).getByRole("list", { name: "Say" });
  expect(within(say).getAllByRole("listitem").map((li) => li.textContent)).toEqual([
    "“It failed.”",
    "“Why did it fail?”",
    "“What did we do, or not do?”",
  ]);
  expect(within(say).getByText("we").tagName).toBe("EM");
  const avoid = within(frame).getByRole("list", { name: "Avoid" });
  const struck = within(avoid).getAllByRole("listitem");
  expect(struck.map((li) => li.textContent)).toEqual([
    "“What could go wrong?”",
    "“If it were to fail…”",
    "“Any risks we should think about?”",
  ]);
  for (const li of struck) expect(li.firstElementChild?.tagName).toBe("DEL");
});

test("Go off the record works without reading aloud first", async () => {
  const { calls } = consoleServer({ phase: phase("03") });
  render(<PressDayConsole id={7} />);

  await userEvent.click(await screen.findByRole("button", { name: "Go off the record" }));

  await waitFor(() =>
    expect(calls.find((c) => c.url === "/api/press-days/7/advance/")?.body).toEqual({ phase: "03" }),
  );
});

test("the script's month is the edition date's, even on the 1st west of UTC", async () => {
  vi.stubEnv("TZ", "America/Los_Angeles");
  consoleServer({ phase: phase("03"), edition_date: "2027-05-01" });
  render(<PressDayConsole id={7} />);

  expect(await screen.findByText("It's May 1, 2027.")).toBeInTheDocument();
  expect(screen.getByText("Saturday, May 1, 2027")).toBeInTheDocument();
});
