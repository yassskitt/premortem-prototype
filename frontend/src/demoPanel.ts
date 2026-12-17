/** The demo window names each read-only panel's frame `demo-panel:<name>`. The name stays with the
 * frame through every navigation inside it, and the API serves that panel's actor's session. */
export const DEMO_PANEL_PREFIX = "demo-panel:";

/** The header naming this frame's demo panel, if it is one. */
export function demoPanel(): Record<string, string> {
  const name = window.name.startsWith(DEMO_PANEL_PREFIX) ? window.name.slice(DEMO_PANEL_PREFIX.length) : "";
  return name ? { "X-Demo-Panel": name } : {};
}
