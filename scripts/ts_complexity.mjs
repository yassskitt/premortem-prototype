// Print every TypeScript function's complexity score under a frontend/src tree, as JSON.
//
//   node scripts/ts_complexity.mjs <dir>
//
// Scores come from frontend/src/complexity.ts, the same scorer the budget test uses, so a
// retrospective and `make check` never disagree. Test files and test helpers are skipped, as the
// budget skips them. Needs Node 22.18 or later, which runs TypeScript files directly.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import { complexities } from "../frontend/src/complexity.ts";

const TEST = /\.test\.tsx?$|^setupTests\.ts$|^testApi\.ts$/;
const root = process.argv[2];
const found = [];

function walk(dir) {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.tsx?$/.test(entry) && !TEST.test(entry)) {
      const file = relative(root, path);
      for (const { name, score } of complexities(readFileSync(path, "utf8"))) {
        found.push({ name, file, ccn: score });
      }
    }
  }
}

walk(root);
process.stdout.write(JSON.stringify(found));
