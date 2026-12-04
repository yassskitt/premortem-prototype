import designTokensJson from "../../docs/design/advance-edition/tokens.json?raw";
import tokensCss from "./tokens.css?raw";

interface DesignTokens {
  color: { tokens: { name: string; value: { light: string; dark: string } }[] };
  spacing: { tokens: { name: string; value: string }[] };
  radius: { tokens: { name: string; value: string }[] };
  border: { tokens: { name: string; value: string }[] };
  size: { tokens: { name: string; value: string }[] };
}

const design = JSON.parse(designTokensJson) as DesignTokens;

type Declarations = Record<string, string>;
interface Block {
  selector: string;
  media: string | null;
  declarations: Declarations;
}

/** Every rule in the file, with the @media it sits in, if any. */
function blocks(css: string): Block[] {
  const found: Block[] = [];
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const rule = /([^{}]+)\{([^{}]*)\}/g;
  const media = /@media([^{]+)\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g;
  const outside = text.replace(media, (_whole, query: string, body: string) => {
    for (const [, selector, decls] of body.matchAll(rule)) {
      found.push({ selector: (selector as string).trim(), media: query.trim(), declarations: parse(decls as string) });
    }
    return "";
  });
  for (const [, selector, decls] of outside.matchAll(rule)) {
    found.push({ selector: (selector as string).trim(), media: null, declarations: parse(decls as string) });
  }
  return found;
}

function parse(body: string): Declarations {
  const out: Declarations = {};
  for (const [, name, value] of body.matchAll(/--([\w-]+)\s*:\s*([^;]+);/g)) {
    out[name as string] = (value as string).trim();
  }
  return out;
}

const RULES = blocks(tokensCss);

function rule(match: (b: Block) => boolean, what: string): Declarations {
  const hits = RULES.filter(match);
  expect(hits, what).toHaveLength(1);
  return (hits[0] as Block).declarations;
}

const THEMES = {
  light: () => rule((b) => b.media === null && b.selector.includes(':root[data-theme="light"]'), "light rule"),
  device: () => rule((b) => b.media === "(prefers-color-scheme: dark)" && b.selector === ":root", "device dark rule"),
  dark: () => rule((b) => b.media === null && b.selector === ':root[data-theme="dark"]', "forced dark rule"),
};

function colours(declarations: Declarations): Declarations {
  const out: Declarations = {};
  for (const { name } of design.color.tokens) {
    const value = declarations[name];
    if (value !== undefined) out[name] = value.toLowerCase();
  }
  return out;
}

function expected(theme: "light" | "dark"): Declarations {
  return Object.fromEntries(design.color.tokens.map((t) => [t.name, t.value[theme].toLowerCase()]));
}

test("the light theme is the default and can be forced", () => {
  expect(RULES.find((b) => b.media === null && b.selector.includes(':root[data-theme="light"]'))?.selector).toMatch(
    /^:root,/,
  );
  expect(colours(THEMES.light())).toEqual(expected("light"));
});

test("a dark device gets the dark theme", () => {
  expect(colours(THEMES.device())).toEqual(expected("dark"));
});

test('data-theme="dark" forces the dark theme', () => {
  expect(colours(THEMES.dark())).toEqual(expected("dark"));
});

test("space, radius, border and size tokens match the design system", () => {
  const shared = Object.assign({}, ...RULES.filter((b) => b.media === null && b.selector === ":root").map((b) => b.declarations));
  const tokens = [...design.spacing.tokens, ...design.radius.tokens, ...design.border.tokens, ...design.size.tokens];
  expect(tokens.length).toBeGreaterThan(0);
  for (const { name, value } of tokens) {
    expect(shared[name], name).toBe(value);
  }
});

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

test.each(["light", "device", "dark"] as const)("the %s theme keeps text at 4.5:1 or more", (theme) => {
  const palette = THEMES[theme]();
  for (const [text, background] of TEXT_PAIRS) {
    const ratio = contrast(palette[text] as string, palette[background] as string);
    expect(ratio, `${text} on ${background}`).toBeGreaterThanOrEqual(4.5);
  }
});
