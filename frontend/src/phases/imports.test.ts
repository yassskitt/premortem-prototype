// A phase folder draws on shared modules only: never another phase's folder, and never the
// surfaces that import the registry, which would make the imports go round in a circle.

const SOURCES = import.meta.glob<string>("./**/*.{ts,tsx}", {
  query: "?raw",
  import: "default",
  eager: true,
});

/** The surfaces that dispatch through the registry, by their path under src. */
const SURFACES = ["Console", "Phone", "SharedScreen"];

/** Joins a relative import onto the importing file's folder, both as paths under src. */
function resolve(from: string, specifier: string): string {
  const parts = from.split("/").slice(0, -1);
  for (const step of specifier.split("/")) {
    if (step === "..") parts.pop();
    else if (step !== ".") parts.push(step);
  }
  return parts.join("/");
}

/** The imports a phase folder's app file may not make. `path` is under src, e.g.
 * "phases/05-on-the-record/Console.tsx". */
export function forbiddenImports(path: string, source: string): string[] {
  const folder = path.split("/")[1];
  const specifiers = [...source.matchAll(/^import[^;]*?from "(\.[^"]*)";/gms)].map((m) => m[1]!);
  return specifiers.filter((specifier) => {
    const target = resolve(path, specifier).replace(/\.tsx?$/, "");
    const [top, inPhases] = target.split("/");
    if (top === "phases" && inPhases !== undefined && target.split("/").length > 2) return inPhases !== folder;
    return SURFACES.includes(target);
  });
}

const phaseFiles = Object.entries(SOURCES)
  .map(([path, text]) => [`phases/${path.slice(2)}`, text] as const)
  .filter(([path]) => path.split("/").length > 2 && !/\.test\.tsx?$/.test(path));

test("the glob reads the phase folders' files", () => {
  expect(phaseFiles.map(([path]) => path)).toContain("phases/05-on-the-record/Console.tsx");
});

test("no phase folder imports another phase's folder or a surface", () => {
  const found = phaseFiles.flatMap(([path, text]) => forbiddenImports(path, text).map((s) => `${path}: ${s}`));
  expect(found).toEqual([]);
});

test("an import of another phase's folder or a surface is caught, and a shared module isn't", () => {
  const source = [
    'import { Sharing } from "../06b-putting-it-together/Console";',
    'import { PressDayConsole } from "../../Console";',
    'import {\n  Phone,\n} from "../../Phone";',
    'import { SharedScreen } from "../../SharedScreen";',
    'import { Button } from "../../ui";',
    'import type { ConsoleViewProps } from "../types";',
    'import { Pieces } from "./Pieces";',
  ].join("\n");
  expect(forbiddenImports("phases/05-on-the-record/Console.tsx", source)).toEqual([
    "../06b-putting-it-together/Console",
    "../../Console",
    "../../Phone",
    "../../SharedScreen",
  ]);
});
