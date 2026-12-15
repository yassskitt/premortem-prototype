/** Reading the app's stylesheets in tests: their rules, with comments and @media wrappers removed. */

export interface CssRule {
  selector: string;
  body: string;
}

export function cssRules(css: string): CssRule[] {
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "").replace(/@media[^{]+\{((?:[^{}]*\{[^{}]*\})*[^{}]*)\}/g, "$1");
  return [...text.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => ({
    selector: (selector as string).trim(),
    body: body as string,
  }));
}

/** The text sizes that have a token: body, ui, hint and kicker, caption. */
const TOKEN_SIZES = /\b(?:font-size:\s*|font:[^;]*?\s)(?:12|13|15|16)px\b/;

/** Declarations that set a tokened text size as raw px. Rules in the display face keep raw sizes. */
export function rawTextSizes(css: string): string[] {
  return cssRules(css)
    .filter((r) => !r.body.includes("var(--font-display)"))
    .flatMap((r) =>
      r.body
        .split(";")
        .map((d) => d.trim())
        .filter((d) => TOKEN_SIZES.test(d))
        .map((d) => `${r.selector} { ${d} }`),
    );
}

const SHEETS = import.meta.glob<string>("./**/*.css", { query: "?raw", import: "default", eager: true });

/** Every stylesheet under src as text, keyed by its path under src. */
export const STYLESHEETS: Record<string, string> = Object.fromEntries(
  Object.entries(SHEETS).map(([path, text]) => [path.slice(2), text]),
);

/** The stylesheets an import list such as styles.css loads, in load order, as paths under src. */
export function importedBy(list: string): string[] {
  const dir = list.slice(0, list.lastIndexOf("/") + 1);
  return [...(STYLESHEETS[list] ?? "").matchAll(/^@import "\.\/([^"]+)";$/gm)].map((m) => dir + m[1]);
}

/** The text an import list loads, joined in load order. */
export function joined(list: string): string {
  return importedBy(list)
    .map((path) => STYLESHEETS[path] ?? "")
    .join("\n");
}
