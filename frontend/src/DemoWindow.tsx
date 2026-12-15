import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ApiError, post, primeCsrf, request } from "./api";
import { DEMO_PANEL_PREFIX } from "./demoPanel";
import { usePoll } from "./poll";
import { Button, Kicker } from "./ui";

type PanelName = "console" | "screen" | "phone" | "owner";
type Actor = "owner" | "facilitator" | "room";

export interface DemoState {
  step: number;
  of: number;
  actor: Actor;
  /** What happens in the step shown, and why it matters. */
  what: string;
  why: string;
  busy: boolean;
  finished: boolean;
  /** The one or two panels the step shows, in order, and each one's page. */
  shown: PanelName[];
  panels: Partial<Record<PanelName, string>>;
}

interface Device {
  width: number;
  height: number;
}

export const LAPTOP: Device = { width: 1280, height: 800 };
export const SHARED_SCREEN: Device = { width: 1600, height: 900 };
export const PHONE: Device = { width: 390, height: 844 };

/** The scale that fits a device's page into a cell without changing its proportions. */
export function fit(cell: { width: number; height: number }, device: Device): number {
  if (cell.width <= 0 || cell.height <= 0) return 1;
  return Math.min(cell.width / device.width, cell.height / device.height);
}

const ROLE: Record<Actor, string> = {
  owner: "The owner",
  facilitator: "The facilitator",
  room: "The room",
};

const PANEL: Record<PanelName, { title: string; device: Device }> = {
  console: { title: "The facilitator's console", device: LAPTOP },
  screen: { title: "The shared screen", device: SHARED_SCREEN },
  phone: { title: "A contributor's phone", device: PHONE },
  owner: { title: "The owner's laptop", device: LAPTOP },
};

interface FrameProps {
  panel: PanelName;
  path: string;
}

/** A page drawn at its device's size and scaled to fit the cell; it takes no clicks. */
function ScaledFrame({ panel, path }: FrameProps) {
  const { title, device } = PANEL[panel];
  const cell = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);
  useLayoutEffect(() => {
    const element = cell.current;
    if (!element || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setScale(fit(entry.contentRect, device));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [device]);
  return (
    // Each cell's share of the width follows its device's proportions, so side by side both fill
    // the height.
    <section className="demo-cell" aria-label={title} style={{ flexGrow: device.width / device.height }}>
      <Kicker tone="dim">{title}</Kicker>
      <div className="demo-fit" ref={cell}>
        <div className="demo-device" style={{ width: device.width * scale, height: device.height * scale }}>
          <iframe
            title={title}
            src={path}
            // The frame's name carries its panel through every page it moves to; see demoPanel.ts.
            // The shared screen needs no session.
            name={panel === "screen" ? undefined : DEMO_PANEL_PREFIX + panel}
            tabIndex={-1}
            className="demo-frame"
            style={{ width: device.width, height: device.height, transform: `scale(${scale})` }}
          />
        </div>
      </div>
    </section>
  );
}

function Stage({ state }: { state: DemoState }) {
  return (
    <div className="demo-stage">
      {state.shown.map((panel) => {
        const path = state.panels[panel];
        // Keyed by panel, so a frame is made afresh, with its actor's session, when the panel changes.
        return path ? <ScaledFrame key={panel} panel={panel} path={path} /> : null;
      })}
    </div>
  );
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

/** The demo window at /demo/: the whole story as a presentation, moved on by Next, → or space. */
export function DemoWindow() {
  const load = useCallback(() => request<DemoState>("/api/demo/"), []);
  const { data, error, replace } = usePoll(load);
  const [refused, setRefused] = useState("");
  useEffect(() => {
    void primeCsrf();
  }, []);

  const press = useCallback(
    async (button: "next" | "restart") => {
      setRefused("");
      // A clicker's next key goes to the window, not to the button just pressed.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      try {
        replace(await post<DemoState>(`/api/demo/${button}/`));
      } catch (failed) {
        setRefused(failed instanceof Error ? failed.message : String(failed));
      }
    },
    [replace],
  );

  const canGo = data !== undefined && !data.busy && !data.finished;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.key !== "ArrowRight" && event.key !== " ") || isTyping(event.target)) return;
      // Space would otherwise also press whichever button has focus, such as Restart.
      event.preventDefault();
      if (canGo) void press("next");
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [canGo, press]);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <main className="page demo-window">
        <p>The demo runs only with make demo STORY=1.</p>
      </main>
    );
  }
  if (!data) return <main className="page demo-window" aria-busy="true" />;

  return (
    <main className={`demo-window demo-role-${data.actor}`} data-testid="demo-window">
      {/* Keyed by actor, so the bar wipes in again at each change of hands. */}
      <header key={data.actor} className="demo-story" data-testid="demo-story">
        <p className="demo-role">{ROLE[data.actor]}</p>
        <h1 className="demo-what" aria-live="polite">
          {data.what}
        </h1>
        <p className="demo-why">{data.why}</p>
      </header>
      <Stage state={data} />
      <footer className="demo-controls">
        {refused && (
          <p className="demo-hint" role="alert">
            {refused}
          </p>
        )}
        <span className="demo-count" aria-label={`Step ${data.step} of ${data.of}`}>
          {data.step} / {data.of}
        </span>
        <Button variant="primary" arrow disabled={!canGo} onClick={() => void press("next")}>
          {data.busy ? "Working…" : "Next step"}
        </Button>
        <Button onClick={() => void press("restart")}>Restart</Button>
      </footer>
    </main>
  );
}
