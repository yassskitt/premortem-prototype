import { useCallback, useEffect, useState } from "react";

import { ApiError, post, primeCsrf, request } from "./api";
import { DEMO_PANEL_PREFIX } from "./demoPanel";
import { usePoll } from "./poll";
import { Button, Kicker } from "./ui";

type PanelName = "console" | "screen" | "phone" | "owner";

export interface DemoState {
  step: number;
  label: string;
  waiting_on_console: boolean;
  finished: boolean;
  panels: Record<PanelName, string | null>;
}

interface PanelProps {
  name: PanelName;
  title: string;
  path: string | null;
  /** Only the console takes clicks; the rest show what their actor sees. */
  interactive?: boolean;
}

function Panel({ name, title, path, interactive = false }: PanelProps) {
  return (
    <section className={`demo-panel demo-panel-${name}`} aria-label={title}>
      <Kicker tone="dim">{title}</Kicker>
      {path === null ? (
        <p className="demo-panel-empty">Opens on press day.</p>
      ) : (
        <iframe
          title={title}
          src={path}
          // The frame's name carries the panel through every page it moves to; see api.ts.
          name={interactive || name === "screen" ? undefined : DEMO_PANEL_PREFIX + name}
          tabIndex={interactive ? undefined : -1}
          className={interactive ? "demo-frame" : "demo-frame demo-frame-still"}
        />
      )}
    </section>
  );
}

/** The demo window at /demo/: the owner's whole story around press day, one panel per surface. */
export function DemoWindow() {
  const load = useCallback(() => request<DemoState>("/api/demo/"), []);
  const { data, error, replace } = usePoll(load);
  const [refused, setRefused] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    void primeCsrf();
  }, []);

  if (error instanceof ApiError && error.status === 404) {
    return (
      <main className="page demo-window">
        <p>The demo runs only with make demo STORY=1.</p>
      </main>
    );
  }
  if (!data) return <main className="page demo-window" aria-busy="true" />;

  async function next() {
    setBusy(true);
    setRefused("");
    try {
      replace(await post<DemoState>("/api/demo/next/"));
    } catch (failed) {
      setRefused(failed instanceof Error ? failed.message : String(failed));
    } finally {
      setBusy(false);
    }
  }

  const { panels } = data;
  const blocked = busy || data.waiting_on_console || data.finished;
  return (
    <main className="demo-window">
      <header className="demo-bar">
        <Kicker>Demo window</Kicker>
        <p className="demo-label" aria-live="polite">
          {data.label}
        </p>
        <Button variant="primary" arrow disabled={blocked} onClick={() => void next()}>
          Next step
        </Button>
        {data.waiting_on_console && <p className="demo-hint">Waiting on the console</p>}
        {refused && (
          <p className="demo-hint" role="alert">
            {refused}
          </p>
        )}
      </header>
      <div className="demo-panels">
        <Panel name="console" title="Facilitator's console" path={panels.console} interactive />
        <Panel name="screen" title="Shared screen" path={panels.screen} />
        <Panel name="phone" title="A contributor's phone" path={panels.phone} />
        <Panel name="owner" title="The owner's phone" path={panels.owner} />
      </div>
    </main>
  );
}
