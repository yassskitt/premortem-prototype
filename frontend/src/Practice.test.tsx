import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { goTo } from "./navigate";
import { FACILITATED as DETAIL, sent, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));


beforeEach(() => vi.mocked(goTo).mockClear());

function renderPractice() {
  visit("/facilitating/42/practice/");
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "kitt@example.com", name: "Kitt Morgan", facilitator: false }),
    "GET /api/facilitating/42/": () => Response.json(DETAIL),
    "POST /api/facilitating/42/practice/": (body) => Response.json({ ...DETAIL, ...(body as object) }),
    "POST /api/facilitating/42/confirm/": () => Response.json({ ...DETAIL, confirmed_at: "2026-10-16T10:00:00+00:00" }),
    "GET /api/csrf/": () => Response.json({ ok: true }),
  });
  return { ...render(<App />), user: userEvent.setup(), calls };
}

const tabs = () => within(screen.getByRole("list", { name: "Practice progress" }));

test("walks the four moments with Back and Next, the story filled in", async () => {
  const { user } = renderPractice();
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent("Four moments where your voice matters.");
  expect(screen.getByText("· Practice run")).toBeInTheDocument();
  expect(screen.getByText("Facilitator")).toBeInTheDocument();
  expect(screen.getByText("Step 6 · about 5 minutes · example data")).toBeInTheDocument();
  expect(screen.getByText("“It’s April 1, 2027. The usage-based pricing launch failed. Alone, in silence, write every reason it failed.”")).toBeInTheDocument();
  expect(screen.getByText("Usage-based pricing launch fails")).toBeInTheDocument();
  expect(tabs().getByRole("button", { current: "step" })).toHaveTextContent("Hold the frame");
  await user.click(screen.getByRole("button", { name: "Next →" }));
  expect(screen.getByRole("heading", { name: "Dana goes last, every pass." })).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "← Back" }));
  expect(screen.getByRole("heading", { name: "Say it as a fact. Then stop talking." })).toBeInTheDocument();
  await user.click(tabs().getByRole("button", { name: /Off the record/ }));
  expect(screen.getByRole("button", { name: "Finish practice" })).toBeInTheDocument();
});

test("finishing records practice done, then confirming picks a date", async () => {
  const { user, calls } = renderPractice();
  await screen.findByRole("heading", { level: 1 });
  for (let i = 0; i < 3; i++) await user.click(screen.getByRole("button", { name: "Next →" }));
  await user.click(screen.getByRole("button", { name: "Finish practice" }));
  expect(sent(calls, "/api/facilitating/42/practice/")).toEqual([{ practice: "done" }]);
  expect(await screen.findByText("✓ Practice done")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Confirm the setup with Dana." })).toBeInTheDocument();
  expect(screen.getByText("4:00")).toBeInTheDocument();
  expect(screen.getByText("3 votes, max 2")).toBeInTheDocument();
  expect(screen.getByText("Top 3")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Pick a date/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("checkbox", { name: /I've read the story and these settings work for me./ }));
  expect(screen.getByText(/Dana sees you're confirmed, and scheduling opens for you both./)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: /Pick a date with Dana/ }));
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/facilitating/"));
  expect(sent(calls, "/api/facilitating/42/confirm/")).toEqual([{ confirm: true }]);
});

test("skipping records it and goes to confirming", async () => {
  const { user, calls } = renderPractice();
  await screen.findByRole("heading", { level: 1 });
  expect(screen.getByText(/Dana sees a Note \(F2\); nothing is held up./)).toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Skip practice" }));
  expect(sent(calls, "/api/facilitating/42/practice/")).toEqual([{ practice: "skipped" }]);
  expect(await screen.findByRole("heading", { name: "Confirm the setup with Dana." })).toBeInTheDocument();
  expect(screen.getByText("Practice skipped")).toBeInTheDocument();
});

test("a session this account doesn't facilitate is not found", async () => {
  visit("/facilitating/9/practice/");
  stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "kitt@example.com", name: "Kitt", facilitator: false }),
    "GET /api/facilitating/9/": () => Response.json({ error: "not found" }, { status: 404 }),
  });
  render(<App />);
  expect(await screen.findByRole("alert")).toHaveTextContent("not found");
});
