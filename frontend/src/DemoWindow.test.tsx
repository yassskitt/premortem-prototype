import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { App } from "./App";
import { request } from "./api";
import type { DemoState } from "./DemoWindow";
import { stubApi, visit } from "./testApi";

const STATE: DemoState = {
  step: 1,
  label: "Next: Morgan agrees to go last and not to rebut.",
  waiting_on_console: false,
  finished: false,
  panels: { console: "/console/", screen: null, phone: null, owner: "/pre-mortems/7/" },
};
const PRESS_DAY: DemoState = {
  ...STATE,
  step: 7,
  label: "Press day: run the room in the console, through to print.",
  waiting_on_console: true,
  panels: { console: "/press-days/3/", screen: "/screen/abc/", phone: "/join/", owner: "/join/" },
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

function frame(title: string): HTMLIFrameElement {
  return screen.getByTitle(title) as HTMLIFrameElement;
}

test("shows the four panels, and only the console takes clicks", async () => {
  renderWindow(PRESS_DAY);
  expect(await screen.findByText(PRESS_DAY.label)).toBeInTheDocument();
  expect(frame("Facilitator's console").getAttribute("src")).toBe("/press-days/3/");
  expect(frame("Shared screen").getAttribute("src")).toBe("/screen/abc/");
  expect(frame("A contributor's phone").getAttribute("src")).toBe("/join/");
  expect(frame("The owner's phone").getAttribute("src")).toBe("/join/");
  expect(frame("Facilitator's console")).not.toHaveClass("demo-frame-still");
  expect(frame("Facilitator's console").name).toBe("");
  for (const still of ["Shared screen", "A contributor's phone", "The owner's phone"]) {
    expect(frame(still)).toHaveClass("demo-frame-still");
    expect(frame(still)).toHaveAttribute("tabindex", "-1");
  }
  expect(frame("A contributor's phone").name).toBe("demo-panel:phone");
  expect(frame("The owner's phone").name).toBe("demo-panel:owner");
});

test("next step is off while the console has the turn", async () => {
  renderWindow(PRESS_DAY);
  expect(await screen.findByRole("button", { name: /Next step/ })).toBeDisabled();
  expect(screen.getByText("Waiting on the console")).toBeInTheDocument();
});

test("a panel with nothing to show yet says so", async () => {
  renderWindow(STATE);
  expect(await screen.findByLabelText("Shared screen")).toHaveTextContent("Opens on press day.");
  expect(screen.queryByTitle("Shared screen")).toBeNull();
});

test("next step asks for the owner's next step and shows the answer", async () => {
  const after = { ...STATE, step: 2, label: "Next: Morgan lists who's in the room." };
  const calls = renderWindow(STATE, { "POST /api/demo/next/": () => Response.json(after, { status: 202 }) });
  await userEvent.click(await screen.findByRole("button", { name: /Next step/ }));
  expect(await screen.findByText(after.label)).toBeInTheDocument();
  expect(calls.some((c) => c.method === "POST" && c.url === "/api/demo/next/")).toBe(true);
});

test("a refused next step is said", async () => {
  renderWindow(STATE, {
    "POST /api/demo/next/": () => Response.json({ error: "Sign in as demo in the console first." }, { status: 403 }),
  });
  await userEvent.click(await screen.findByRole("button", { name: /Next step/ }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Sign in as demo in the console first.");
});

test("without a running demo the window says how to start one", async () => {
  renderWindow(STATE, { "GET /api/demo/": () => Response.json({ error: "not found" }, { status: 404 }) });
  expect(await screen.findByText("The demo runs only with make demo STORY=1.")).toBeInTheDocument();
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
