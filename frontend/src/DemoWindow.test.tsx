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
  note: "Morgan tags Ben as the skeptic and invites a facilitator.",
  has_play: true,
  busy: false,
  played: true,
  finished: false,
  shown: ["owner"],
  panels: { owner: "/pre-mortems/7/roles/" },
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
  expect(screen.getByText("1 / 10")).toBeInTheDocument();
  expect(screen.queryByText(/Next:/)).not.toBeInTheDocument();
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

test("a step lands first: Play in the story bar plays it, and Next step waits", async () => {
  const landed = { ...FACILITATOR_TURN, played: false, note: "" };
  const playing = { ...landed, busy: true, note: "The facilitator accepts Morgan's invite." };
  const calls = renderWindow(landed, { "POST /api/demo/play/": () => Response.json(playing, { status: 202 }) });
  const bar = await screen.findByTestId("demo-story");
  expect(screen.getByText(landed.why)).toBeInTheDocument();
  expect(screen.getByRole("button", { name: /Next step/ })).toBeDisabled();
  expect(screen.getByTestId("demo-note")).toHaveTextContent("");
  await userEvent.click(within(bar).getByRole("button", { name: /Play/ }));
  expect(await within(bar).findByRole("button", { name: /Playing…/ })).toBeDisabled();
  expect(screen.getByTestId("demo-note")).toHaveTextContent(playing.note);
  expect(screen.getByRole("button", { name: /Next step/ })).toBeDisabled();
  expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/play/"]);
});

test("once a step has played, Play goes and next step lands on the next", async () => {
  const after = { ...FACILITATOR_TURN, played: false };
  const calls = renderWindow(SETUP, { "POST /api/demo/next/": () => Response.json(after, { status: 202 }) });
  const next = await screen.findByRole("button", { name: /Next step/ });
  expect(screen.queryByRole("button", { name: /Play/ })).not.toBeInTheDocument();
  expect(screen.getByTestId("demo-note")).toHaveTextContent(SETUP.note);
  await userEvent.click(next);
  await screen.findByRole("heading", { name: after.what });
  expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/next/"]);
});

test("a step of one part has no Play: it plays as it lands", async () => {
  const calls = renderWindow({ ...PRESS_DAY, has_play: false, played: false, busy: true });
  expect(await screen.findByRole("button", { name: /Next step/ })).toBeDisabled();
  expect(screen.queryByRole("button", { name: /Play/ })).not.toBeInTheDocument();
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  expect(calls.some((c) => c.method === "POST")).toBe(false);
});

test.each([
  ["plays a landed step", { ...SETUP, played: false }, "/api/demo/play/"],
  ["moves on once it has played", SETUP, "/api/demo/next/"],
])("the arrow and space each press: %s", async (_name, state, url) => {
  const calls = renderWindow(state, {
    "POST /api/demo/play/": () => Response.json(state, { status: 202 }),
    "POST /api/demo/next/": () => Response.json(state, { status: 202 }),
  });
  await screen.findByTestId("demo-story");
  fireEvent.keyDown(document.body, { key: "ArrowRight" });
  fireEvent.keyDown(document.body, { key: " " });
  fireEvent.keyDown(document.body, { key: "ArrowLeft" });
  await vi.waitFor(() => expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([url, url]));
});

test("space after restart plays rather than restarting again", async () => {
  const calls = renderWindow(SETUP, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 1, played: false }, { status: 202 }),
    "POST /api/demo/play/": () => Response.json(SETUP, { status: 202 }),
  });
  const restart = await screen.findByRole("button", { name: "Restart" });
  await userEvent.click(restart);
  restart.focus();
  fireEvent.keyDown(restart, { key: " " });
  await vi.waitFor(() => expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual(["/api/demo/restart/", "/api/demo/play/"]));
});

test("the story ends on a link to how it works, and restart plays it again", async () => {
  const calls = renderWindow({ ...SETUP, step: 10, finished: true }, {
    "POST /api/demo/restart/": () => Response.json({ ...SETUP, step: 1, busy: true }, { status: 202 }),
  });
  expect(await screen.findByRole("link", { name: /How it works/ })).toHaveAttribute("href", "/how-it-works/");
  expect(screen.queryByRole("button", { name: /Next step|Play/ })).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Restart" }));
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/demo/restart/")).toBe(true);
});

test("a frame whose page isn't open yet says so", async () => {
  renderWindow({ ...PRESS_DAY, step: 3, actor: "facilitator", played: false, shown: ["console", "screen"], panels: { console: "/facilitating/7/practice/" } });
  expect(await screen.findByText("Not open yet.")).toBeInTheDocument();
  expect(frames().map((f) => f.title)).toEqual(["The facilitator's console"]);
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
