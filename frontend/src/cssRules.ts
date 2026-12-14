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
