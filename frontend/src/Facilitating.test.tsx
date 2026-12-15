import { act, render, screen } from "@testing-library/react";

import { App } from "./App";
import { goTo } from "./navigate";
import { FACILITATED as DETAIL, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const SCHEDULED = {
  ...DETAIL,
  practice: "done",
  confirmed_at: "2026-10-16T10:00:00+00:00",
  outsider: "Ade Bello",
  holds: [{ id: "S3", reason: "Top 3 only" }],
  schedule: { ...DETAIL.schedule, date: "2026-12-03", start: "10:00", minutes: 60 },
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 9, 16, 12));
});

function renderHome(sessions: object[]) {
  visit("/facilitating/");
  stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "kitt@example.com", name: "Kitt Morgan", facilitator: false }),
    "GET /api/facilitating/": () => Response.json({ pre_mortems: sessions.map((s) => ({ id: (s as { id: number }).id })) }),
    "GET /api/facilitating/42/": () => Response.json(sessions[0]),
  });
  render(<App />);
}

test("with no sessions, says how one starts", async () => {
  renderHome([]);
  expect(await screen.findByText("Sessions you're facilitating · 0")).toBeInTheDocument();
  expect(screen.getByText("When an owner invites you, open their link.")).toBeInTheDocument();
});

test("a scheduled session shows when, the proofs preview and what's not open yet", async () => {
  renderHome([SCHEDULED]);
  expect(await screen.findByText("Sessions you're facilitating · 1")).toBeInTheDocument();
  expect(screen.getByText("· Facilitator")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Usage-based pricing launch");
  expect(screen.getByText("For Dana Ortiz")).toBeInTheDocument();
  expect(screen.getByText("✓ Press day scheduled")).toBeInTheDocument();
  expect(screen.getByText("Thu, Dec 3 · 10:00–11:00am")).toBeInTheDocument();
  expect(screen.getByText("60 min booked · 55 needed · 6 contributors · 43 days before Dana commits")).toBeInTheDocument();
  expect(screen.getByText("48")).toBeInTheDocument();
  expect(screen.getByText("8 of 8")).toBeInTheDocument();
  expect(screen.getByText("Agreed")).toBeInTheDocument();
  expect(screen.getByText("Skeptic + outsider")).toBeInTheDocument();
  expect(screen.getByText("60 min, 43 days early")).toBeInTheDocument();
  expect(screen.getByText(/Acknowledged holds: S3 Short slot. Top 3 only Any Dana acknowledges show here with their reason./)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "On press day" })).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Redo practice" })).toHaveAttribute("href", "/facilitating/42/practice/");
  expect(screen.getByText("Opens 30 minutes before start: Dec 3, 9:30am.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open proofs" })).toBeDisabled();
  expect(screen.getByRole("button", { name: "Test the shared screen" })).toBeDisabled();
  expect(screen.getByText("Not open yet in the alpha.")).toBeInTheDocument();
});

test("Open proofs opens 30 minutes before the start, on the browser's clock", async () => {
  vi.setSystemTime(new Date(2026, 11, 3, 9, 29));
  renderHome([SCHEDULED]);
  expect(await screen.findByRole("button", { name: "Open proofs" })).toBeDisabled();
  expect(screen.getByText("Opens 30 minutes before start: Dec 3, 9:30am.")).toBeInTheDocument();
});

test("left open, the home turns Open proofs on when the time comes", async () => {
  vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
  vi.setSystemTime(new Date(2026, 11, 3, 9, 29, 45));
  renderHome([SCHEDULED]);
  expect(await screen.findByRole("button", { name: "Open proofs" })).toBeDisabled();
  act(() => vi.advanceTimersByTime(30_000));
  expect(screen.getByRole("link", { name: "Open proofs" })).toHaveAttribute("href", "/facilitating/42/proofs/");
});

test("from 30 minutes before the start, Open proofs goes to the proofs", async () => {
  vi.setSystemTime(new Date(2026, 11, 3, 9, 30));
  renderHome([SCHEDULED]);
  expect(await screen.findByRole("link", { name: "Open proofs" })).toHaveAttribute("href", "/facilitating/42/proofs/");
  expect(screen.queryByText(/Opens 30 minutes before start/)).toBeNull();
});

test("once the press day is open, the session goes to the console", async () => {
  vi.setSystemTime(new Date(2026, 11, 3, 9, 40));
  renderHome([{ ...SCHEDULED, press_day: { id: 7, screen_url: "/screen/tok/", phase: "02", join_code: "4F2KQR" } }]);
  expect(await screen.findByText("Press day open")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Go to the console" })).toHaveAttribute("href", "/press-days/7/");
  expect(screen.queryByText("Run the session")).toBeNull();
  expect(screen.queryByRole("link", { name: "Open proofs" })).toBeNull();
});

test("before scheduling, it says so and counts the story from the API", async () => {
  renderHome([{ ...DETAIL, story_passed: 6 }]);
  expect(await screen.findByText("Not scheduled yet")).toBeInTheDocument();
  expect(screen.getByText("6 of 8")).toBeInTheDocument();
  expect(screen.getByText("Not set")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Start practice" })).toBeInTheDocument();
});

test("signed out goes to sign in", async () => {
  visit("/facilitating/");
  stubApi({ "GET /api/auth/me/": () => Response.json({ username: null, name: null, facilitator: false }) });
  render(<App />);
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});
