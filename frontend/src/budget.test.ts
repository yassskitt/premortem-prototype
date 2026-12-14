import { parse } from "@babel/parser";
import { COMPLEXITY_EXCEPTIONS, FILE_LINE_EXCEPTIONS, MAX_COMPLEXITY, MAX_FILE_LINES } from "./budget";

type Node = { type: string; [key: string]: unknown };

const SOURCES = import.meta.glob<string>("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

// Keyed by path under src, without the leading "./".
const FILES = Object.fromEntries(Object.entries(SOURCES).map(([path, text]) => [path.slice(2), text]));

const isTestCode = (path: string) =>
  /\.test\.tsx?$/.test(path) || path === "setupTests.ts" || path === "testApi.ts";

const FUNCTIONS = new Set([
  "FunctionDeclaration",
  "FunctionExpression",
  "ArrowFunctionExpression",
  "ObjectMethod",
  "ClassMethod",
  "ClassPrivateMethod",
]);

const BRANCHES = new Set([
  "IfStatement",
  "ConditionalExpression",
  "ForStatement",
  "ForInStatement",
  "ForOfStatement",
  "WhileStatement",
  "DoWhileStatement",
  "CatchClause",
]);

function isNode(value: unknown): value is Node {
  return typeof value === "object" && value !== null && typeof (value as Node).type === "string";
}

function children(node: Node): Node[] {
  const found: Node[] = [];
  for (const [key, value] of Object.entries(node)) {
    if (key === "loc" || key.endsWith("Comments")) continue;
    for (const item of Array.isArray(value) ? value : [value]) {
      if (isNode(item)) found.push(item);
    }
  }
  return found;
}

function adds(node: Node): number {
  if (BRANCHES.has(node.type)) return 1;
  if (node.type === "SwitchCase") return node.test ? 1 : 0;
  if (node.type === "LogicalExpression") return 1;
  return 0;
}

function nameOf(fn: Node, parent: Node | null): string {
  const line = (fn.loc as { start: { line: number } }).start.line;
  const named = (n: unknown) => (isNode(n) && typeof n.name === "string" ? n.name : null);
  return (
    named(fn.id) ??
    named(fn.key) ??
    (parent?.type === "VariableDeclarator" ? named(parent.id) : null) ??
    (parent?.type === "ObjectProperty" || parent?.type === "ClassProperty" ? named(parent.key) : null) ??
    `<anonymous at line ${line}>`
  );
}

// Every function in the source with its score: 1, plus 1 per branch, loop, catch and logical
// operator in its own body, the way ESLint's complexity rule counts. A nested function is scored
// on its own and adds nothing to the function around it.
export function complexities(source: string): { name: string; score: number }[] {
  const ast = parse(source, { sourceType: "module", plugins: ["typescript", "jsx"] });
  const scores: { name: string; score: number }[] = [];
  const score = (fn: Node, parent: Node | null) => {
    const entry = { name: nameOf(fn, parent), score: 1 };
    scores.push(entry);
    const walk = (node: Node, parentNode: Node) => {
      if (FUNCTIONS.has(node.type)) return score(node, parentNode);
      entry.score += adds(node);
      for (const child of children(node)) walk(child, node);
    };
    for (const child of children(fn)) walk(child, fn);
  };
  const top = (node: Node, parent: Node | null) => {
    if (FUNCTIONS.has(node.type)) return score(node, parent);
    for (const child of children(node)) top(child, node);
  };
  top(ast.program as unknown as Node, null);
  return scores;
}

export function lineCount(text: string): number {
  if (text === "") return 0;
  return text.split("\n").length - (text.endsWith("\n") ? 1 : 0);
}

// Measures against a limit with capped exceptions: an unlisted figure over the limit fails, a
// listed one fails when it passes its cap, or when it is back within the limit but still listed.
export function overBudget(
  figures: Record<string, number>,
  limit: number,
  exceptions: Record<string, number>,
): string[] {
  const problems: string[] = [];
  for (const [key, figure] of Object.entries(figures)) {
    const cap = exceptions[key];
    if (cap === undefined) {
      if (figure > limit) problems.push(`${key} is ${figure}, over the limit of ${limit}`);
    } else if (figure > cap) {
      problems.push(`${key} is ${figure}, over its cap of ${cap}`);
    } else if (figure <= limit) {
      problems.push(`${key} is ${figure}, within the limit of ${limit}: remove its exception`);
    }
  }
  for (const key of Object.keys(exceptions)) {
    if (!(key in figures)) problems.push(`${key} is listed as an exception but no longer exists`);
  }
  return problems;
}

function functionFigures(files: Record<string, string>): Record<string, number> {
  const figures: Record<string, number> = {};
  for (const [path, text] of Object.entries(files)) {
    if (isTestCode(path)) continue;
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

test("no function scores above the complexity limit, beyond its capped exception", () => {
  expect(overBudget(functionFigures(FILES), MAX_COMPLEXITY, COMPLEXITY_EXCEPTIONS)).toEqual([]);
});

test("no file reaches 1,111 lines, beyond its capped exception", () => {
  expect(overBudget(lineFigures(FILES), MAX_FILE_LINES, FILE_LINE_EXCEPTIONS)).toEqual([]);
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
  expect(overBudget(functionFigures(files), MAX_COMPLEXITY, {})).toEqual([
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
  expect(overBudget(lineFigures(files), MAX_FILE_LINES, {})).toEqual([
    "Long.test.tsx is 1111, over the limit of 1110",
  ]);
});

test("an exception fails past its cap, and once back within the limit", () => {
  const exceptions = { over: 30, within: 30, held: 30, gone: 30 };
  expect(overBudget({ over: 31, within: 20, held: 30 }, 20, exceptions)).toEqual([
    "over is 31, over its cap of 30",
    "within is 20, within the limit of 20: remove its exception",
    "gone is listed as an exception but no longer exists",
  ]);
});
