import { fireEvent, render, screen, within } from "@testing-library/react";

import { App } from "./App";
import type { FacilitatedDetail } from "./facilitatingApi";
import { goTo } from "./navigate";
import { FACILITATED, stubApi, visit } from "./testApi";

vi.mock("./navigate", () => ({ goTo: vi.fn() }));

const READY: FacilitatedDetail = {
  ...FACILITATED,
  practice: "done",
  confirmed_at: "2026-10-16T10:00:00+00:00",
  outsider: "Ade Bello",
  room: [
    { name: "Sam Lee", team: "Sales Ops" },
    { name: "Priya Raman", team: "" },
    { name: "Ade Bello", team: "Partners" },
  ],
  schedule: { ...FACILITATED.schedule, date: "2026-12-03", start: "10:00", minutes: 60 },
};

const OPENED: FacilitatedDetail = {
  ...READY,
  press_day: { id: 7, screen_url: "/screen/tok/", phase: "02", join_code: "4F2KQR" },
};

beforeEach(() => {
  vi.mocked(goTo).mockClear();
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date(2026, 11, 3, 9, 34));
});

function renderProofs(...details: FacilitatedDetail[]) {
  visit("/facilitating/42/proofs/");
  const served = [...details];
  const calls = stubApi({
    "GET /api/auth/me/": () => Response.json({ username: "kitt@example.com", name: "Kitt Morgan", facilitator: false }),
    "GET /api/csrf/": () => Response.json({}),
    "GET /api/facilitating/42/": () => Response.json(served.length > 1 ? served.shift() : served[0]),
    "POST /api/facilitating/42/press-day/": () => Response.json({ press_day: 7, screen_url: "/screen/tok/" }, { status: 201 }),
  });
  render(<App />);
  return calls;
}

test("before the press day exists: the proofs, the join code not open and the room closed", async () => {
  renderProofs(READY);
  expect(await screen.findByText("· Press day · Step 8 of 11")).toBeInTheDocument();
  expect(screen.getByText("not open")).toBeInTheDocument();
  expect(screen.getByText(/Thu Dec 3 · 9:34am/)).toBeInTheDocument();
  expect(screen.getByText("26 min")).toBeInTheDocument();
  expect(screen.getByText("Kitt Morgan")).toBeInTheDocument();
  expect(screen.getByText("Facilitator · not a contributor")).toBeInTheDocument();
  expect(screen.getByRole("navigation", { name: "Your journey" })).toBeInTheDocument();
  expect(screen.getByText("Proofs · CTA 4")).toBeInTheDocument();
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("One last look before we print.");
  expect(screen.getByText(/so the room gets exactly what Dana prepared\./)).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Before we go to print · from prep" })).toBeInTheDocument();
  expect(screen.getByText("0 needed · 0 open holds")).toBeInTheDocument();
  expect(screen.getByText("8 of 8 · locked")).toBeInTheDocument();
  expect(screen.getByText("Agreed Oct 16")).toBeInTheDocument();
  expect(screen.getByText("6 contributors · ~55 min")).toBeInTheDocument();
  expect(screen.getByText("Skeptic + outsider named")).toBeInTheDocument();
  expect(screen.getByText("Accepted · practice done")).toBeInTheDocument();
  expect(screen.getByText("60 min · 43 days early")).toBeInTheDocument();
  expect(screen.getByText("Ack’d holds")).toBeInTheDocument();
  expect(
    screen.getByText(/None. Any Dana acknowledged would show here with their reason, so you can name it before the headline./),
  ).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "On the record · planned order" })).toBeInTheDocument();
  expect(screen.getByText("Planned from your room. Whoever joins sets the final order, owner last.")).toBeInTheDocument();
  expect(
    screen.getByText("Skeptic and outsider tags are only on your screen. Phones and the shared screen show names."),
  ).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Room check" })).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Open the shared screen on the projector" })).toBeEnabled();
  expect(screen.getByRole("button", { name: "Open the room" })).toBeDisabled();
  expect(screen.getByText("Connect the shared screen first. It shows the join code.")).toBeInTheDocument();
  expect(screen.queryByText("Shows the join code on the shared screen. Phones can join from here on.")).toBeNull();
  expect(screen.getByText("From your practice run")).toBeInTheDocument();
  expect(screen.getByText("Say the headline as fact, then stop talking.")).toBeInTheDocument();
  expect(screen.getByText("If Dana replies while others are on the record: “Hold that until the round ends.”")).toBeInTheDocument();
  expect(screen.getByText("Every top risk leaves with an owner and a sign to watch.")).toBeInTheDocument();
});

test("the planned order ends with the owner, with the role tags", async () => {
  renderProofs(READY);
  const order = within((await screen.findByRole("heading", { name: "On the record · planned order" })).parentElement!);
  const names = order.getAllByRole("listitem").map((li) => li.textContent);
  expect(names).toEqual(["01Sam LeeSkeptic", "02Priya Raman", "03Ade BelloOutsider", "04Dana OrtizOwner · last"]);
});

test("acknowledged holds show with their reasons, and the counts come from the API", async () => {
  renderProofs({
    ...READY,
    holds: [{ id: "S3", reason: "Top 3 only" }],
    needed: ["R2"],
    open_holds: ["S2", "S3"],
  });
  expect(await screen.findByText("1 needed · 2 open holds")).toBeInTheDocument();
  expect(screen.getByText(/S3 Short slot. Top 3 only/)).toBeInTheDocument();
  expect(screen.queryByText(/None. Any Dana/)).toBeNull();
});

test("opening the shared screen creates the press day, opens it in a new tab and opens the room", async () => {
  const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  const calls = renderProofs(READY, OPENED);
  const button = await screen.findByRole("button", { name: "Open the shared screen on the projector" });
  fireEvent.click(button);
  expect(button).toBeDisabled();
  const room = await screen.findByRole("link", { name: "Open the room" });
  expect(open).toHaveBeenCalledWith("", "_blank");
  expect(tab.location.href).toBe("/screen/tok/");
  expect(tab.opener).toBeNull();
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/facilitating/42/press-day/")).toBe(true);
  expect(room).toHaveAttribute("href", "/press-days/7/");
  await vi.waitFor(() => expect(button).toBeEnabled());
  expect(room).toHaveClass("ae-btn-primary");
  expect(document.querySelectorAll(".ae-btn-primary")).toHaveLength(1);
  expect(screen.getByText("Shows the join code on the shared screen. Phones can join from here on.")).toBeInTheDocument();
  expect(screen.queryByText("Connect the shared screen first. It shows the join code.")).toBeNull();
  expect(screen.getByText("4F2KQR")).toBeInTheDocument();
  expect(screen.queryByText("not open")).toBeNull();
  open.mockRestore();
});

test("a refused open closes the tab and says why", async () => {
  const tab = { opener: {}, location: { href: "" }, close: vi.fn() };
  const open = vi.spyOn(window, "open").mockReturnValue(tab as unknown as Window);
  renderProofs(READY);
  const button = await screen.findByRole("button", { name: "Open the shared screen on the projector" });
  stubApi({
    "POST /api/facilitating/42/press-day/": () => Response.json({ error: "Confirm the setup before opening the room." }, { status: 400 }),
  });
  fireEvent.click(button);
  expect(await screen.findByRole("alert")).toHaveTextContent("Confirm the setup before opening the room.");
  expect(tab.close).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Open the room" })).toBeDisabled();
  open.mockRestore();
});

test("signed out goes to sign in", async () => {
  visit("/facilitating/42/proofs/");
  stubApi({
    "GET /api/auth/me/": () => Response.json({ username: null, name: null, facilitator: false }),
    "GET /api/csrf/": () => Response.json({}),
  });
  render(<App />);
  await vi.waitFor(() => expect(goTo).toHaveBeenCalledWith("/sign-in/"));
});

test("renders after a press day already exists", async () => {
  renderProofs(OPENED);
  expect(await screen.findByRole("link", { name: "Open the room" })).toHaveAttribute("href", "/press-days/7/");
});
