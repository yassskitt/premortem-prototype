import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { request } from "./api";
import { type DemoState, fit, LAPTOP, PHONE, SHARED_SCREEN } from "./DemoWindow";
import { stubApi, visit } from "./testApi";

const SETUP: DemoState = {
  step: 1,
  of: 10,
  actor: "owner",
  what: "Morgan puts a decision to the test.",
  why: "Morgan names the bet and invites the people most likely to see it fail.",
  busy: false,
  finished: false,
  shown: ["owner"],
  panels: { owner: "/pre-mortems/7/roles/" },
  log: [
    { kind: "step", step: 1, actor: "owner", text: "Morgan puts a decision to the test." },
    { kind: "part", step: 1, actor: "owner", who: "Morgan", text: "Morgan writes up the decision." },
  ],
  progress: [
    { parts: 4, done: 1 },
    ...Array.from({ length: 9 }, () => ({ parts: 2, done: 0 })),
  ],
};
const FACILITATOR_TURN: DemoState = {
  ...SETUP,
  step: 2,
  actor: "facilitator",
  what: "A neutral facilitator takes it on.",
  why: "Morgan doesn't run the session.",
  shown: ["console"],
  panels: { console: "/facilitating/7/practice/" },
};
const PRESS_DAY: DemoState = {
  ...SETUP,
  step: 4,
  actor: "room",
  what: "The headline: it has already failed.",
  why: "Imagining the failure as fact makes people name risks.",
  shown: ["screen", "phone"],
  panels: { screen: "/screen/abc/", phone: "/join/" },
};
const PRINTED: DemoState = {
  ...PRESS_DAY,
  step: 8,
  shown: ["screen", "owner"],
  panels: { screen: "/screen/abc/", owner: "/pre-mortems/7/" },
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

test("the story bar names whose turn it is, what happens and why, with one frame", async () => {
  renderWindow(SETUP);
  expect(await screen.findByRole("heading", { name: SETUP.what })).toBeInTheDocument();
  expect(screen.getByText(SETUP.why)).toBeInTheDocument();
  expect(screen.getByTestId("demo-story")).toHaveTextContent("The owner");
  expect(screen.getByTestId("demo-window")).toHaveClass("demo-role-owner");
  expect(screen.queryByText(/Next:/)).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: /Next|Play/ })).not.toBeInTheDocument();
  const [frame, ...more] = frames();
  expect(more).toEqual([]);
  expect(frame?.title).toBe("The owner's laptop");
  expect(frame?.getAttribute("src")).toBe("/pre-mortems/7/roles/");
  expect(frame?.name).toBe("demo-panel:owner");
  expect(frame).toHaveAttribute("tabindex", "-1");
});

test("the bar takes the facilitator's colour and the frame their console on their turn", async () => {
  renderWindow(FACILITATOR_TURN);
  expect(await screen.findByTestId("demo-story")).toHaveTextContent("The facilitator");
  expect(screen.getByTestId("demo-window")).toHaveClass("demo-role-facilitator");
  const [frame, ...more] = frames();
  expect(more).toEqual([]);
  expect(frame?.getAttribute("src")).toBe("/facilitating/7/practice/");
  expect(frame?.name).toBe("demo-panel:console");
});

test("press day shows two frames, the screen and a phone, in order", async () => {
  renderWindow(PRESS_DAY);
  expect(await screen.findByTestId("demo-story")).toHaveTextContent("The room");
  expect(screen.getByTestId("demo-window")).toHaveClass("demo-role-room");
  const shown = frames().map((f) => [f.title, f.getAttribute("src"), f.name]);
  expect(shown).toEqual([
    ["The shared screen", "/screen/abc/", ""],
    ["A contributor's phone", "/join/", "demo-panel:phone"],
  ]);
});

test("each frame's share of the width follows its device", async () => {
  renderWindow(PRINTED);
  await screen.findByTestId("demo-story");
  const grow = Array.from(document.querySelectorAll<HTMLElement>(".demo-cell")).map((c) => Number(c.style.flexGrow));
  expect(grow).toEqual([1.77778, 1.6]);
  expect(frames().map((f) => f.name)).toEqual(["", "demo-panel:owner"]);
});

test("the log reads like a chat: a heading per step, a message per part, by role", async () => {
  renderWindow({
    ...PRESS_DAY,
    log: [
      ...SETUP.log,
      { kind: "part", step: 3, actor: "facilitator", who: "The facilitator", text: "Press day opens." },
      { kind: "part", step: 4, actor: "room", who: "The room", text: "Every screen shows the headline." },
    ],
  });
  const log = await screen.findByRole("list", { name: "What has happened" });
  const items = within(log).getAllByRole("listitem").filter((li) => li.textContent);
  expect(items.map((li) => li.className.split(" ").at(-1))).toEqual([
    "demo-log-step",
    "demo-log-owner",
    "demo-log-facilitator",
    "demo-log-room",
  ]);
  expect(items[3]).toHaveTextContent("The roomEvery screen shows the headline.");
});

test("the progress bar has a segment per step, sized by its parts and filled by those played", async () => {
  renderWindow(SETUP);
  const bar = await screen.findByRole("progressbar", { name: "Step 1 of 10" });
  expect(bar).toHaveAttribute("aria-valuenow", "1");
  expect(bar).toHaveAttribute("aria-valuemax", "22");
  const segments = Array.from(bar.children) as HTMLElement[];
  expect(segments.map((s) => Number(s.style.flexGrow))).toEqual([4, 2, 2, 2, 2, 2, 2, 2, 2, 2]);
  expect((segments[0]?.firstChild as HTMLElement).style.width).toBe("25%");
  expect(segments[0]).toHaveClass("demo-progress-current");
});

test("space and the right arrow each move the story on, and other keys don't", async () => {
  const calls = renderWindow(SETUP, { "POST /api/demo/next/": () => Response.json(SETUP, { status: 202 }) });
  await screen.findByTestId("demo-story");
  fireEvent.keyDown(document.body, { key: " " });
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  await vi.waitFor(() => expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/next/", "/api/demo/next/"]));
});

test("space after restart moves the story on rather than restarting again", async () => {
  const calls = renderWindow(SETUP, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 1 }, { status: 202 }),
    "POST /api/demo/next/": () => Response.json(SETUP, { status: 202 }),
  });
  const restart = await screen.findByRole("button", { name: "Restart" });
  await userEvent.click(restart);
  restart.focus();
  fireEvent.keyDown(restart, { key: " " });
  await vi.waitFor(() => expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/restart/", "/api/demo/next/"]));
});

test("space does nothing while a part plays", async () => {
  const calls = renderWindow({ ...PRESS_DAY, busy: true });
  expect(await screen.findByText("Playing…")).toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: " " });
  expect(calls.some((c) => c.method === "POST")).toBe(false);
});

test("the story ends on a link to how it works, and restart plays it again", async () => {
  const calls = renderWindow({ ...SETUP, step: 10, finished: true }, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 1, busy: true }, { status: 202 }),
  });
  expect(await screen.findByRole("link", { name: /How it works/ })).toHaveAttribute("href", "/how-it-works/");
  await userEvent.click(screen.getByRole("button", { name: "Restart" }));
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/demo/restart/")).toBe(true);
});

test("a frame whose page isn't open yet says so", async () => {
  renderWindow({ ...PRESS_DAY, step: 3, actor: "facilitator", shown: ["console", "screen"], panels: { console: "/facilitating/7/practice/" } });
  expect(await screen.findByText("Not open yet.")).toBeInTheDocument();
  expect(frames().map((f) => f.title)).toEqual(["The facilitator's console"]);
});

test("a refused press is said", async () => {
  renderWindow(SETUP, {
    "POST /api/demo/next/": () => Response.json({ error: "The last part is still playing." }, { status: 409 }),
  });
  await screen.findByTestId("demo-story");
  fireEvent.keyDown(document.body, { key: " " });
  expect(await screen.findByRole("alert")).toHaveTextContent("The last part is still playing.");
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
