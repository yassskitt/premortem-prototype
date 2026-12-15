import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { request } from "./api";
import { type DemoState, fit, LAPTOP, PHONE, SHARED_SCREEN } from "./DemoWindow";
import { stubApi, visit } from "./testApi";

const SETUP: DemoState = {
  step: 4,
  of: 22,
  act: "setup",
  actor: "owner",
  caption: "Morgan tags the skeptic and invites a facilitator. Next: The facilitator accepts the invite.",
  busy: false,
  finished: false,
  panels: { console: null, screen: null, phone: null, owner: "/pre-mortems/7/roles/" },
};
const FACILITATOR_TURN: DemoState = {
  ...SETUP,
  step: 5,
  actor: "facilitator",
  caption: "The facilitator accepts the invite. Next: The facilitator runs the practice.",
  panels: { ...SETUP.panels, console: "/invites/abc/" },
};
const PRESS_DAY: DemoState = {
  ...SETUP,
  step: 10,
  act: "press_day",
  actor: "room",
  caption: "The room moves on to 03 · The headline. Next: The room moves on to 04 · Off the record.",
  panels: { console: "/press-days/3/", screen: "/screen/abc/", phone: "/join/", owner: "/join/" },
};
const AFTER: DemoState = {
  ...SETUP,
  step: 18,
  act: "after",
  actor: "owner",
  panels: { console: null, screen: null, phone: null, owner: "/pre-mortems/7/debrief/" },
};

function renderWindow(state: DemoState, routes: Parameters<typeof stubApi>[0] = {}) {
  visit("/demo/");
  const calls = stubApi({
    "GET /api/csrf/": () => Response.json({ ok: true }),
    "GET /api/demo/": () => Response.json(state),
    ...routes,
  });
  render(<App />);
  return calls;
}

function frames(): HTMLIFrameElement[] {
  return Array.from(document.querySelectorAll("iframe"));
}

test("setup shows one large frame of the owner's laptop, marked as theirs", async () => {
  renderWindow(SETUP);
  expect(await screen.findByText(SETUP.caption)).toBeInTheDocument();
  expect(screen.getByTestId("demo-actor")).toHaveTextContent("The owner's laptop");
  expect(screen.getByTestId("demo-actor")).toHaveClass("demo-actor-owner");
  expect(screen.getByText("Step 4 of 22")).toBeInTheDocument();
  const [frame, ...more] = frames();
  expect(more).toEqual([]);
  expect(frame?.getAttribute("src")).toBe("/pre-mortems/7/roles/");
  expect(frame?.name).toBe("demo-panel:owner");
  expect(frame).toHaveAttribute("tabindex", "-1");
});

test("the frame switches to the facilitator's laptop on their turn", async () => {
  renderWindow(FACILITATOR_TURN);
  expect(await screen.findByTestId("demo-actor")).toHaveTextContent("The facilitator's laptop");
  expect(screen.getByTestId("demo-actor")).toHaveClass("demo-actor-facilitator");
  const [frame, ...more] = frames();
  expect(more).toEqual([]);
  expect(frame?.getAttribute("src")).toBe("/invites/abc/");
  expect(frame?.name).toBe("demo-panel:console");
});

test("press day shows the four panels, each borrowing its actor's session", async () => {
  renderWindow(PRESS_DAY);
  expect(await screen.findByTestId("demo-actor")).toHaveTextContent("Press day · the room");
  const shown = Object.fromEntries(frames().map((f) => [f.title, [f.getAttribute("src"), f.name]]));
  expect(shown).toEqual({
    "Facilitator's console": ["/press-days/3/", "demo-panel:console"],
    "Shared screen": ["/screen/abc/", ""],
    "A contributor's phone": ["/join/", "demo-panel:phone"],
    "The owner's phone": ["/join/", "demo-panel:owner"],
  });
});

test("after print the story closes on the owner's laptop", async () => {
  renderWindow(AFTER);
  expect(await screen.findByTestId("demo-actor")).toHaveTextContent("The owner's laptop");
  const [frame, ...more] = frames();
  expect(more).toEqual([]);
  expect(frame?.getAttribute("src")).toBe("/pre-mortems/7/debrief/");
});

test("next step, the right arrow and space each ask for the next step", async () => {
  const after = { ...FACILITATOR_TURN };
  const calls = renderWindow(SETUP, { "POST /api/demo/next/": () => Response.json(after, { status: 202 }) });
  await userEvent.click(await screen.findByRole("button", { name: /Next step/ }));
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  fireEvent.keyDown(document.body, { key: " " });
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  await screen.findByText(after.caption);
  expect(calls.filter((c) => c.method === "POST" && c.url === "/api/demo/next/")).toHaveLength(3);
});

test("space after restart moves the story on rather than restarting again", async () => {
  const calls = renderWindow(SETUP, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 0 }, { status: 202 }),
    "POST /api/demo/next/": () => Response.json(SETUP, { status: 202 }),
  });
  const restart = await screen.findByRole("button", { name: "Restart" });
  await userEvent.click(restart);
  restart.focus();
  fireEvent.keyDown(restart, { key: " " });
  await vi.waitFor(() => expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/restart/", "/api/demo/next/"]));
});

test("next step is off and says so while a step runs", async () => {
  const calls = renderWindow({ ...PRESS_DAY, busy: true });
  expect(await screen.findByRole("button", { name: /Working…/ })).toBeDisabled();
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(calls.some((c) => c.method === "POST")).toBe(false);
});

test("restart asks for the story to play again", async () => {
  const calls = renderWindow({ ...AFTER, finished: true }, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 0, busy: true }, { status: 202 }),
  });
  expect(await screen.findByRole("button", { name: /Next step/ })).toBeDisabled();
  await userEvent.click(screen.getByRole("button", { name: "Restart" }));
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/demo/restart/")).toBe(true);
});

test("a refused press is said", async () => {
  renderWindow(SETUP, {
    "POST /api/demo/next/": () => Response.json({ error: "The last step is still running." }, { status: 409 }),
  });
  await userEvent.click(await screen.findByRole("button", { name: /Next step/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("The last step is still running.");
});

test("without a running demo the window says how to start one", async () => {
  renderWindow(SETUP, { "GET /api/demo/": () => Response.json({ error: "not found" }, { status: 404 }) });
  expect(await screen.findByText("The demo runs only with make demo STORY=1.")).toBeInTheDocument();
});

test("a page fits its cell without changing its proportions", () => {
  expect(fit({ width: 640, height: 800 }, LAPTOP)).toBe(0.5);
  expect(fit({ width: 1600, height: 450 }, SHARED_SCREEN)).toBe(0.5);
  expect(fit({ width: 390, height: 1688 }, PHONE)).toBe(1);
  expect(fit({ width: 0, height: 800 }, PHONE)).toBe(1);
});

test("a request from a demo panel's frame names the panel", async () => {
  const fetched = vi.fn(async (_url: string, _init?: RequestInit) => Response.json({}));
  vi.stubGlobal("fetch", fetched);
  window.name = "demo-panel:owner";
  try {
    await request("/api/phone/");
  } finally {
    window.name = "";
  }
  await request("/api/phone/");
  const headers = fetched.mock.calls.map(([, init]) => new Headers(init?.headers).get("X-Demo-Panel"));
  expect(headers).toEqual(["owner", null]);
});
