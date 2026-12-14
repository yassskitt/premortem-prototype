import { cssRules, rawTextSizes } from "./cssRules";
import stylesCss from "./styles.css?raw";

const TOKEN_VALUES = ["0px", "2px", "3px", "4px", "8px", "12px", "16px", "24px", "32px", "48px", "72px", "999px"];
const RULES = cssRules(stylesCss);

test("the page stylesheet takes colours from the tokens", () => {
  expect(stylesCss).toContain(".page");
  expect(stylesCss.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
});

test("spacing, borders and radii use a token wherever one has the value", () => {
  const raw = [...stylesCss.matchAll(/^\s*((?:margin|padding|gap|border|border-radius)[a-z-]*):\s*([^;]+);/gm)]
    .filter(([, , value]) => (value as string).split(/\s+/).some((v) => TOKEN_VALUES.includes(v) || v === "1px"))
    .map(([line]) => (line as string).trim());
  expect(raw).toEqual([]);
});

test("text sizes with a token use it, outside the display face", () => {
  expect(rawTextSizes(stylesCss)).toEqual([]);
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
