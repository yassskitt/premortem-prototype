// @vitest-environment-options {"url": "https://abc-def.trycloudflare.com/screen/tok/"}
import { render, screen, within } from "@testing-library/react";

import type { ScreenState } from "./api";
import { SharedScreen } from "./SharedScreen";
import { phase, stubApi } from "./testApi";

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

afterEach(() => vi.unstubAllGlobals());

test("on the public address the screen shows a QR code for joining at that address", async () => {
  const calls = stubApi({ "GET /api/screen/tok/": () => Response.json(ROOM) });
  render(<SharedScreen token="tok" />);

  const qr = await screen.findByRole("img", { name: "QR code to join on your phone" });
  expect(qr).toHaveAttribute("data-text", "https://abc-def.trycloudflare.com/join/?code=ABC234");
  expect(qr.querySelector("path")?.getAttribute("d")).toMatch(/^M\d/);
  expect(screen.getByText("ABC234")).toBeInTheDocument();
  expect(screen.queryByText("Open this screen from the console's public link")).not.toBeInTheDocument();
  expect(screen.getByText("abc-def.trycloudflare.com/join")).toBeInTheDocument();
  // Drawn in the page: the only request is the screen's own state.
  expect(new Set(calls.map((c) => c.url))).toEqual(new Set(["/api/screen/tok/"]));
});

test("after 02 the join block keeps the QR code and the address to type", async () => {
  stubApi({ "GET /api/screen/tok/": () => Response.json({ ...ROOM, phase: phase("04"), seconds_left: 120 }) });
  render(<SharedScreen token="tok" />);

  const join = await screen.findByRole("complementary", { name: "Join" });
  expect(within(join).getByRole("img", { name: "QR code to join on your phone" })).toHaveAttribute(
    "data-text",
    "https://abc-def.trycloudflare.com/join/?code=ABC234",
  );
  expect(within(join).getByText("abc-def.trycloudflare.com/join")).toBeInTheDocument();
  expect(within(join).getByText("ABC234")).toBeInTheDocument();
});

test("in 10 the screen shows no QR code", async () => {
  stubApi({ "GET /api/screen/tok/": () => Response.json({ ...ROOM, phase: phase("10") }) });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("heading", { name: "Corrected edition" })).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.queryByText("abc-def.trycloudflare.com/join")).not.toBeInTheDocument();
});
