import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ApiError, post, primeCsrf, request } from "./api";
import { DEMO_PANEL_PREFIX } from "./demoPanel";
import { HOW } from "./Pitch";
import { usePoll } from "./poll";
import { Kicker } from "./ui";

type PanelName = "console" | "screen" | "phone" | "owner";
type Actor = "owner" | "facilitator" | "room";

/** A line in the window's log: a step landed on, or a part played and who played it. */
export type LogLine =
  | { kind: "step"; step: number; actor: Actor; text: string }
  | { kind: "part"; step: number; actor: Actor; who: string; text: string };

export interface DemoState {
  step: number;
  of: number;
  actor: Actor;
  /** What happens in the step shown, and why it matters. */
  what: string;
  why: string;
  busy: boolean;
  /** The last part has played: the window points to how it works. */
  finished: boolean;
  /** The one or two panels the step shows, in order, and each one's page. */
  shown: PanelName[];
  panels: Partial<Record<PanelName, string>>;
  log: LogLine[];
  /** Each step's parts, and how many have played. */
  progress: { parts: number; done: number }[];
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
  /** Null until the step's play opens the page, such as the shared screen before press day. */
  path: string | null;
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
          {path === null ? (
            <p className="demo-empty">Not open yet.</p>
          ) : (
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
          )}
        </div>
      </div>
    </section>
  );
}

function Stage({ state }: { state: DemoState }) {
  return (
    <div className="demo-stage">
      {state.shown.map((panel) => (
        // Keyed by panel, so a frame is made afresh, with its actor's session, when the panel changes.
        <ScaledFrame key={panel} panel={panel} path={state.panels[panel] ?? null} />
      ))}
    </div>
  );
}

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName);
}

type Press = "next" | "restart";

/** The running log down the left: a heading for each step, a message for each part, by role. */
function Log({ lines, finished }: { lines: LogLine[]; finished: boolean }) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: "end" });
  }, [lines.length, finished]);
  return (
    <ol className="demo-log" aria-label="What has happened" aria-live="polite">
      {lines.map((line, n) =>
        line.kind === "step" ? (
          <li key={n} className="demo-log-step">
            <span className="demo-log-number">{line.step}</span> {line.text}
          </li>
        ) : (
          <li key={n} className={`demo-log-part demo-log-${line.actor}`}>
            <span className="demo-log-who">{line.who}</span>
            {line.text}
          </li>
        ),
      )}
      {finished && (
        <li className="demo-log-end">
          <a href={HOW}>How it works →</a>
        </li>
      )}
      <li ref={end} aria-hidden="true" className="demo-log-anchor" />
    </ol>
  );
}

/** How far the story has come: a segment per step, filled by its parts played. */
function Progress({ progress, step }: { progress: DemoState["progress"]; step: number }) {
  const parts = progress.reduce((sum, p) => sum + p.parts, 0);
  const done = progress.reduce((sum, p) => sum + p.done, 0);
  return (
    <div
      className="demo-progress"
      role="progressbar"
      aria-label={`Step ${step} of ${progress.length}`}
      aria-valuemin={0}
      aria-valuemax={parts}
      aria-valuenow={done}
    >
      {progress.map((p, n) => (
        <span
          key={n}
          className={`demo-progress-step${n + 1 === step ? " demo-progress-current" : ""}`}
          style={{ flexGrow: p.parts }}
        >
          <span className="demo-progress-fill" style={{ width: `${(100 * p.done) / p.parts}%` }} />
        </span>
      ))}
    </div>
  );
}

/** The demo window at /demo/: the story as a presentation in ten steps. The space bar (or →)
 * moves it on: landing on a step, then each of its parts, logged down the left as it plays. At the
 * end, space goes to how it works. */
export function DemoWindow() {
  const load = useCallback(() => request<DemoState>("/api/demo/"), []);
  const { data, error, replace } = usePoll(load);
  const [refused, setRefused] = useState("");
  useEffect(() => {
    void primeCsrf();
  }, []);

  const press = useCallback(
    async (button: Press) => {
      setRefused("");
      // The space bar goes to the window, not to the button just pressed.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      try {
        replace(await post<DemoState>(`/api/demo/${button}/`));
      } catch (failed) {
        setRefused(failed instanceof Error ? failed.message : String(failed));
      }
    },
    [replace],
  );

  const ready = data !== undefined && !data.busy && !data.finished;
  const finished = data?.finished ?? false;
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.key !== "ArrowRight" && event.key !== " ") || isTyping(event.target)) return;
      // Space would otherwise also press whichever button has focus, such as Restart.
      event.preventDefault();
      if (ready) void press("next");
      else if (finished) window.location.assign(HOW);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [ready, finished, press]);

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
        <h1 className="demo-what">{data.what}</h1>
        <p className="demo-why">{data.why}</p>
      </header>
      <div className="demo-body">
        <Log lines={data.log} finished={data.finished} />
        <Stage state={data} />
      </div>
      <footer className="demo-controls">
        <Progress progress={data.progress} step={data.step} />
        {refused && (
          <p className="demo-hint" role="alert">
            {refused}
          </p>
        )}
        <span className="demo-key" aria-hidden="true">
          {data.busy ? "Playing…" : "Space"}
        </span>
        <button type="button" className="demo-restart" onClick={() => void press("restart")}>
          Restart
        </button>
      </footer>
    </main>
  );
}
