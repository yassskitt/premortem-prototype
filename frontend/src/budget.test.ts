import { complexities, lineCount } from "./complexity";
import { MAX_COMPLEXITY, MAX_FILE_LINES } from "./budget";

const SOURCES = import.meta.glob<string>("./**/*.{ts,tsx,css}", {
  query: "?raw",
  import: "default",
  eager: true,
});

// Keyed by path under src, without the leading "./".
const FILES = Object.fromEntries(Object.entries(SOURCES).map(([path, text]) => [path.slice(2), text]));

const isStylesheet = (path: string) => path.endsWith(".css");

const isTestCode = (path: string) =>
  /\.test\.tsx?$/.test(path) || path === "setupTests.ts" || path === "testApi.ts";

// Each figure over the limit, as a problem to report.
export function overBudget(figures: Record<string, number>, limit: number): string[] {
  return Object.entries(figures)
    .filter(([, figure]) => figure > limit)
    .map(([key, figure]) => `${key} is ${figure}, over the limit of ${limit}`);
}

function functionFigures(files: Record<string, string>): Record<string, number> {
  const figures: Record<string, number> = {};
  for (const [path, text] of Object.entries(files)) {
    if (isTestCode(path) || isStylesheet(path)) continue;
    for (const { name, score } of complexities(text)) {
      const key = `${path}:${name}`;
      figures[key] = Math.max(figures[key] ?? 0, score);
    }
  }
  return figures;
}

function lineFigures(files: Record<string, string>): Record<string, number> {
  return Object.fromEntries(Object.entries(files).map(([path, text]) => [path, lineCount(text)]));
}

test("the glob reads app and test files", () => {
  expect(FILES).toHaveProperty(["Console.tsx"]);
  expect(FILES).toHaveProperty(["ui/Button.tsx"]);
  expect(FILES).toHaveProperty(["Console.test.tsx"]);
});

test("the glob reads stylesheets with their real line counts", () => {
  expect(lineFigures(FILES)["layout.css"]).toBeGreaterThan(100);
});

test("no function scores above the complexity limit", () => {
  expect(overBudget(functionFigures(FILES), MAX_COMPLEXITY)).toEqual([]);
});

test("no file reaches 1,111 lines", () => {
  expect(overBudget(lineFigures(FILES), MAX_FILE_LINES)).toEqual([]);
});

test("each branch, loop, catch, non-default case and logical operator adds one", () => {
  const source = `
    function f(a, b) {
      if (a) {}
      const c = a ? 1 : 2;
      switch (b) { case 1: break; case 2: break; default: break; }
      for (;;) {}
      for (const k in a) {}
      for (const v of a) {}
      while (a) {}
      do {} while (a);
      try {} catch {}
      return (a && b || c) ?? 0;
    }`;
  expect(complexities(source)).toEqual([{ name: "f", score: 14 }]);
});

test("a nested function is scored on its own", () => {
  const source = `
    const Outer = () => {
      if (x) {}
      function inner() { return a && b; }
      return <div>{y ? <A /> : null}</div>;
    };`;
  expect(complexities(source)).toEqual([
    { name: "Outer", score: 3 },
    { name: "inner", score: 2 },
  ]);
});

test("a function over the complexity limit fails the budget", () => {
  const branches = Array.from({ length: MAX_COMPLEXITY }, (_, i) => `if (a === ${i}) {}`).join("\n");
  const files = { "Sample.tsx": `export function Sample(a: number) {\n${branches}\n}` };
  expect(overBudget(functionFigures(files), MAX_COMPLEXITY)).toEqual([
    `Sample.tsx:Sample is ${MAX_COMPLEXITY + 1}, over the limit of ${MAX_COMPLEXITY}`,
  ]);
});

test("test code is left out of the complexity limit", () => {
  const branches = Array.from({ length: MAX_COMPLEXITY }, (_, i) => `if (a === ${i}) {}`).join("\n");
  const source = `function sample(a: number) {\n${branches}\n}`;
  expect(functionFigures({ "Sample.test.tsx": source, "setupTests.ts": source, "testApi.ts": source })).toEqual({});
});

test("a file of 1,111 lines fails the budget, and one of 1,110 doesn't", () => {
  const files = { "Long.test.tsx": "x\n".repeat(1111), "Short.ts": "x\n".repeat(1110) };
  expect(overBudget(lineFigures(files), MAX_FILE_LINES)).toEqual([
    "Long.test.tsx is 1111, over the limit of 1110",
  ]);
});
