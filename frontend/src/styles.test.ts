import stylesCss from "./styles.css?raw";

const TOKEN_VALUES = ["0px", "2px", "3px", "4px", "8px", "12px", "16px", "24px", "32px", "48px", "72px", "999px"];

test("the page stylesheet takes colours from the tokens", () => {
  expect(stylesCss).toContain(".page");
  expect(stylesCss.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
});

test("spacing, borders and radii use a token wherever one has the value", () => {
  const raw = [...stylesCss.matchAll(/^\s*((?:margin|padding|gap|border|border-radius)[a-z-]*):\s*([^;]+);/gm)]
    .filter(([, , value]) => (value as string).split(/\s+/).some((v) => TOKEN_VALUES.includes(v) || v === "1px"))
    .map(([line]) => (line as string).trim());
  expect(raw).toEqual([]);
});
