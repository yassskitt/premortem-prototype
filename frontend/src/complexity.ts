// How budget.test.ts and scripts/ts_complexity.mjs score TypeScript: no Vite APIs here, so
// Node can import this file directly.
import { parse } from "@babel/parser";

type Node = { type: string; [key: string]: unknown };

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
