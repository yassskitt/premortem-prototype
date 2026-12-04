// @vitest-environment-options {"url": "https://abc-def.trycloudflare.com/screen/tok/"}
import { render, screen } from "@testing-library/react";

import type { ScreenState } from "./api";
import { SharedScreen } from "./SharedScreen";
import { phase, stubApi } from "./testApi";

const ROOM: ScreenState = {
  decision_name: "Launch in April",
  edition_date: "2027-04-01",
  story: "We ship on the first.",
  join_code: "ABC234",
  phase: phase("02"),
  seconds_left: null,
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
  // Drawn in the page: the only request is the screen's own state.
  expect(calls.map((c) => c.url)).toEqual(["/api/screen/tok/"]);
});

test("the QR code is only for phase 02", async () => {
  stubApi({ "GET /api/screen/tok/": () => Response.json({ ...ROOM, phase: phase("03") }) });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("heading", { name: "Launch in April fails" })).toBeInTheDocument();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
});
