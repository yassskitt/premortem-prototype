import tokensCss from "./tokens.css?raw";

// The Advance Edition palette, as the brief defines it.
const BRIEF = {
  light: {
    bg: "#F4F1EA",
    paper: "#FBF9F4",
    ink: "#16140F",
    ink2: "#3A362D",
    dim: "#5E5A50",
    rule: "#CFC8B8",
    rule2: "#DED8CB",
    accent: "#8C1C13",
    onAccent: "#F4F1EA",
  },
  dark: {
    bg: "#15130F",
    paper: "#1E1B16",
    ink: "#EDE8DD",
    ink2: "#CFC8B8",
    dim: "#A39D90",
    rule: "#3A352C",
    rule2: "#2C2822",
    accent: "#E0705F",
    onAccent: "#15130F",
  },
};

type Theme = Record<string, string>;

function declarations(css: string): Theme {
  const found: Theme = {};
  for (const [, name, value] of css.matchAll(/--([A-Za-z0-9]+):\s*(#[0-9A-Fa-f]{6})\s*;/g)) {
    found[name as string] = (value as string).toUpperCase();
  }
  return found;
}

function themes(css: string): { light: Theme; dark: Theme } {
  const darkStart = css.indexOf("@media (prefers-color-scheme: dark)");
  expect(darkStart).toBeGreaterThan(0);
  return { light: declarations(css.slice(0, darkStart)), dark: declarations(css.slice(darkStart)) };
}

function luminance(hex: string): number {
  const channels = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = channels.map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * (r as number) + 0.7152 * (g as number) + 0.0722 * (b as number);
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return ((hi as number) + 0.05) / ((lo as number) + 0.05);
}

const TEXT_PAIRS: [string, string][] = [
  ["ink", "bg"],
  ["ink", "paper"],
  ["ink2", "bg"],
  ["ink2", "paper"],
  ["dim", "bg"],
  ["dim", "paper"],
  ["onAccent", "accent"],
];

test.each(["light", "dark"] as const)("%s theme matches the brief", (theme) => {
  expect(themes(tokensCss)[theme]).toEqual(BRIEF[theme]);
});

test.each(["light", "dark"] as const)("%s theme keeps text at 4.5:1 or more", (theme) => {
  const palette = themes(tokensCss)[theme];
  for (const [text, background] of TEXT_PAIRS) {
    const ratio = contrast(palette[text] as string, palette[background] as string);
    expect(ratio, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
  }
});
