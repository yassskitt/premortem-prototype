import { cssRules, rawTextSizes } from "../cssRules";
import uiCss from "./ui.css?raw";

const RULES = cssRules(uiCss);

function body(selector: string): string {
  const hits = RULES.filter((r) => r.selector === selector);
  expect(hits, selector).toHaveLength(1);
  return (hits[0] as { body: string }).body;
}

test("component styles take every colour from the tokens", () => {
  expect(uiCss).toContain(".ae-btn");
  expect(uiCss.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
  expect(uiCss).not.toMatch(/\b(rgb|hsl)a?\(/);
});

test("component transitions follow the reduced-motion switch", () => {
  expect(uiCss).toContain("var(--motion)");
  expect(uiCss).not.toMatch(/\b\d+ms\b/);
});

test("an icon button is a circle the size of the touch minimum", () => {
  const rule = body(".ae-btn-icon");
  expect(rule).toContain("width: var(--touch-min);");
  expect(rule).toContain("padding: 0;");
});

test("a monogram is a circle drawn with the round radius", () => {
  expect(body(".ae-monogram")).toContain("border-radius: var(--radius-round);");
});

test("text sizes with a token use it, outside the display face", () => {
  expect(rawTextSizes(uiCss)).toEqual([]);
  expect(body(".ae-kicker")).toContain("font-size: var(--text-kicker);");
});

test("a field's textarea has one rule of its own, and the shared rule leaves its padding and size alone", () => {
  expect(RULES.filter((r) => r.selector === ".ae-field textarea")).toHaveLength(1);
  const own = body(".ae-field textarea");
  expect(own).toContain("padding: var(--space-2) 2px;");
  expect(own).toContain("font-family: var(--font-display);");
  expect(own).toContain("font-size: 19px;");
  const parts = (r: { selector: string }) => r.selector.split(",").map((s) => s.trim()).sort().join(",");
  const shared = RULES.filter((r) => parts(r) === ".ae-field input,.ae-field select,.ae-field textarea");
  expect(shared).toHaveLength(1);
  expect((shared[0] as { body: string }).body).not.toMatch(/\b(?:padding|font-size):/);
});

test("the choices, the confidence rating and the size variants are styled here", () => {
  expect(body(".ae-choices button")).toContain("border-radius: var(--radius-pill);");
  expect(body('.ae-choices button[aria-checked="true"]')).toContain("background: var(--ink);");
  expect(body(".ae-confidence-figure")).toContain("color: var(--accent);");
  expect(body(".ae-timer-lg .ae-timer-value")).toContain("font-size: 160px;");
  expect(body(".ae-board-lg .ae-group-name")).toContain("font-size: 28px;");
  expect(body(".ae-board-lg .ae-piece-text")).toContain("font-size: 20px;");
  expect(body(".ae-votes-lg .ae-vote-name")).toContain("font-size: 32px;");
  expect(body(".ae-votes-lg .ae-vote-track")).toContain("height: 28px;");
  expect(body(".ae-headline-sm .ae-headline-text")).toContain("font-size: 40px;");
});
