import { STYLESHEETS, cssRules, importedBy, joined, rawTextSizes } from "./cssRules";

const TOKEN_VALUES = ["0px", "2px", "3px", "4px", "8px", "12px", "16px", "24px", "32px", "48px", "72px", "999px"];
const PAGE_SHEETS = importedBy("styles.css");
const PAGE_CSS = joined("styles.css");
const RULES = cssRules(PAGE_CSS);

test("styles.css holds only its header and the @import lines that load the page stylesheets", () => {
  expect(PAGE_SHEETS).toContain("layout.css");
  expect(STYLESHEETS["styles.css"]?.replace(/\/\*[\s\S]*?\*\//g, "").trim().split("\n")).toEqual(
    PAGE_SHEETS.map((path) => `@import "./${path}";`),
  );
});

test("every stylesheet is loaded exactly once, by styles.css or ui/ui.css", () => {
  const lists = ["tokens.css", "styles.css", "ui/ui.css"];
  const loaded = [...importedBy("styles.css"), ...importedBy("ui/ui.css")];
  expect(loaded.length).toBe(new Set(loaded).size);
  expect(Object.keys(STYLESHEETS).filter((path) => !lists.includes(path)).sort()).toEqual([...loaded].sort());
});

test("only main.tsx loads stylesheets, in the order tokens, components, pages", () => {
  const sources = import.meta.glob<string>("./**/*.{ts,tsx}", { query: "?raw", import: "default", eager: true });
  const loads = Object.entries(sources).flatMap(([path, text]) =>
    [...text.matchAll(/^import "([^"]+\.css)";$/gm)].map((m) => `${path.slice(2)}: ${m[1]}`),
  );
  expect(loads.filter((load) => !load.includes("@fontsource"))).toEqual([
    "main.tsx: ./tokens.css",
    "main.tsx: ./ui/ui.css",
    "main.tsx: ./styles.css",
  ]);
});

test.each(PAGE_SHEETS)("%s takes colours from the tokens", (path) => {
  expect(STYLESHEETS[path]?.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
});

test("the page stylesheets lay out the page", () => {
  expect(PAGE_CSS).toContain(".page");
});

test.each(PAGE_SHEETS)("%s uses a token for spacing, borders and radii wherever one has the value", (path) => {
  const css = STYLESHEETS[path] ?? "";
  const raw = [...css.matchAll(/^\s*((?:margin|padding|gap|border|border-radius)[a-z-]*):\s*([^;]+);/gm)]
    .filter(([, , value]) => (value as string).split(/\s+/).some((v) => TOKEN_VALUES.includes(v) || v === "1px"))
    .map(([line]) => (line as string).trim());
  expect(raw).toEqual([]);
});

test.each(PAGE_SHEETS)("%s uses the text size tokens, outside the display face", (path) => {
  expect(rawTextSizes(STYLESHEETS[path] ?? "")).toEqual([]);
});

test("a component's own sizes stay with the component", () => {
  // A selector that ends on an ae- class styles the component itself; the page only places it.
  const endsOnComponent = /\.ae-[\w-]+(?:\[[^\]]*\]|:[\w-]+(?:\([^)]*\))?)*$/;
  const sizing = RULES.filter(
    (r) =>
      r.selector.split(",").some((s) => endsOnComponent.test(s.trim())) &&
      /(?:^|[;\s])(?:font-size|font|height):/.test(r.body),
  ).map((r) => r.selector);
  expect(sizing).toEqual([]);
});

test("paper boxes, fields, choices and the confidence slider have no page copy", () => {
  const selectors = RULES.map((r) => r.selector).join("\n");
  for (const copy of [".paper", ".field", ".rating", ".response", ".confidence", ".scale-ends"]) {
    expect(selectors, copy).not.toMatch(new RegExp(`${copy.replace(".", "\\.")}(?![\\w-])`));
  }
  const place = RULES.find((r) => r.selector === ":where(.ae-paper)");
  expect(place?.body).toContain("margin: 0 0 var(--space-5);");
});
