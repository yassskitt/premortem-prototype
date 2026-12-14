import { render, screen, within } from "@testing-library/react";

import { SharedScreen } from "../../SharedScreen";
import { roomScreenApi, SCREEN_ROOM } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 02 the join column says how joining works, with no account", async () => {
  roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);

  const join = await screen.findByRole("complementary", { name: "Join" });
  expect(within(join).getByText("Join on your phone")).toBeInTheDocument();
  expect(within(join).queryByText("Join with code")).not.toBeInTheDocument();
  expect(within(join).getByText("No account. Just your name and email.")).toBeInTheDocument();
});

test("in 02 the screen shows what success looks like under the story, when there is one", async () => {
  roomScreenApi({ ...SCREEN_ROOM, success: "Every checkout on the new provider by March." });
  render(<SharedScreen token="tok" />);

  const success = await screen.findByText("Every checkout on the new provider by March.");
  const kicker = screen.getByText("Success looks like");
  expect(kicker).toHaveClass("ae-kicker-dim");
  const story = screen.getByText("We ship on the first.");
  expect(story.compareDocumentPosition(kicker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(kicker.compareDocumentPosition(success) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});

test("in 02 with no success line the screen shows neither the kicker nor a line", async () => {
  roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);

  await screen.findByText("We ship on the first.");
  expect(screen.queryByText("Success looks like")).not.toBeInTheDocument();
});

test.each([
  [132, "0:48", 132 / 180],
  [220, "0:00", 1],
])("in 02 the screen's large clock shows time left, stopping at 0:00 (%i s spent)", async (spent, shown, bar) => {
  roomScreenApi({ ...SCREEN_ROOM, phase_clock: { budget_seconds: 180, elapsed_seconds: spent } });
  render(<SharedScreen token="tok" />);

  const timer = await screen.findByRole("timer", { name: "Time left" });
  expect(timer).toHaveTextContent(shown);
  expect(timer).toHaveClass("ae-timer-lg");
  expect(timer).not.toHaveClass("ae-timer-over");
  const fill = timer.querySelector<HTMLElement>(".ae-timer-bar > span")!;
  expect(parseFloat(fill.style.width)).toBeCloseTo(bar * 100);
});

test("on the laptop the screen shows the code but no QR, and says where to open it", async () => {
  roomScreenApi(SCREEN_ROOM);
  render(<SharedScreen token="tok" />);

  expect(await screen.findByText("ABC234")).toBeInTheDocument();
  expect(window.location.hostname).toBe("localhost");
  expect(screen.queryByRole("img", { name: "QR code to join on your phone" })).not.toBeInTheDocument();
  expect(screen.getByText("Open this screen from the console's public link")).toBeInTheDocument();
});
