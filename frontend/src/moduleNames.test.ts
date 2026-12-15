// macOS ignores case in file names, so "./Debrief" can resolve to debrief.ts there
// while Linux CI finds Debrief.tsx. Keep module names distinct ignoring case.
const files = Object.keys(import.meta.glob("./**/*.{ts,tsx}"));

test("no two modules differ only by case", () => {
  const byName = new Map<string, Set<string>>();
  for (const file of files) {
    const name = file.replace(/(\.test)?\.tsx?$/, "");
    const key = name.toLowerCase();
    byName.set(key, (byName.get(key) ?? new Set()).add(name));
  }
  const clashes = [...byName.values()].filter((names) => names.size > 1).map((names) => [...names]);
  expect(clashes).toEqual([]);
});
