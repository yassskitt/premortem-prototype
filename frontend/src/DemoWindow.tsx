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
  act: "setup" | "press_day" | "after";
  actor: Actor;
  caption: string;
  busy: boolean;
  finished: boolean;
  panels: Record<PanelName, string | null>;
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

const WHOSE: Record<Actor, string> = {
  owner: "The owner's laptop",
  facilitator: "The facilitator's laptop",
  room: "Press day · the room",
};

interface FrameProps {
  title: string;
  path: string | null;
  device: Device;
  /** The panel whose actor's session the frame borrows; the shared screen needs none. */
  panel?: PanelName;
}

/** A page drawn at its device's size and scaled to fit the cell; it takes no clicks. */
function ScaledFrame({ title, path, device, panel }: FrameProps) {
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
    <section className="demo-cell" aria-label={title}>
      <Kicker tone="dim">{title}</Kicker>
      <div className="demo-fit" ref={cell}>
        {path === null ? (
          <p className="demo-empty">Not in this act.</p>
        ) : (
          <div className="demo-device" style={{ width: device.width * scale, height: device.height * scale }}>
            <iframe
              title={title}
              src={path}
              // The frame's name carries its panel through every page it moves to; see demoPanel.ts.
              name={panel ? DEMO_PANEL_PREFIX + panel : undefined}
              tabIndex={-1}
              className="demo-frame"
              style={{ width: device.width, height: device.height, transform: `scale(${scale})` }}
            />
          </div>
        )}
      </div>
    </section>
  );
}

function Stage({ state }: { state: DemoState }) {
  const { panels, act, actor } = state;
  if (act === "press_day") {
    return (
      <div className="demo-stage demo-stage-press-day">
        <ScaledFrame title="Facilitator's console" path={panels.console} device={LAPTOP} panel="console" />
        <ScaledFrame title="Shared screen" path={panels.screen} device={SHARED_SCREEN} />
        <ScaledFrame title="A contributor's phone" path={panels.phone} device={PHONE} panel="phone" />
        <ScaledFrame title="The owner's phone" path={panels.owner} device={PHONE} panel="owner" />
      </div>
    );
  }
  // One large frame: in setup, whoever acted last; after print, the owner.
  const panel: PanelName = act === "setup" && actor === "facilitator" ? "console" : "owner";
  const title = WHOSE[panel === "console" ? "facilitator" : "owner"];
  return (
    <div className="demo-stage">
      {/* Keyed by panel, so the frame is made afresh with the new actor's session. */}
      <ScaledFrame key={panel} title={title} path={panels[panel]} device={LAPTOP} panel={panel} />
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

  const whose: Actor = data.act === "after" ? "owner" : data.act === "press_day" ? "room" : data.actor;
  return (
    <main className="demo-window">
      {/* Keyed by actor, so the marker's animation plays again at each change of hands. */}
      <div key={whose} className={`demo-actor demo-actor-${whose}`} data-testid="demo-actor">
        {WHOSE[whose]}
      </div>
      <header className="demo-bar">
        <p className="demo-caption" aria-live="polite">
          {data.caption}
        </p>
        <span className="demo-count">
          Step {data.step} of {data.of}
        </span>
        <Button variant="primary" arrow disabled={!canGo} onClick={() => void press("next")}>
          {data.busy ? "Working…" : "Next step"}
        </Button>
        <Button onClick={() => void press("restart")}>Restart</Button>
        {refused && (
          <p className="demo-hint" role="alert">
            {refused}
          </p>
        )}
      </header>
      <Stage state={data} />
    </main>
  );
}
