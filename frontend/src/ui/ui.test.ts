import uiCss from "./ui.css?raw";

test("component styles take every colour from the tokens", () => {
  expect(uiCss).toContain(".ae-btn");
  expect(uiCss.match(/#[0-9a-fA-F]{3,8}\b/g)).toBeNull();
  expect(uiCss).not.toMatch(/\b(rgb|hsl)a?\(/);
});

test("component transitions follow the reduced-motion switch", () => {
  expect(uiCss).toContain("var(--motion)");
  expect(uiCss).not.toMatch(/\b\d+ms\b/);
});

test("an icon button is a circle the size of the touch minimum", () => {
  const rule = uiCss.match(/\.ae-btn-icon \{([^}]*)\}/)?.[1] ?? "";
  expect(rule).toContain("width: var(--touch-min);");
  expect(rule).toContain("padding: 0;");
});

test("a monogram is a circle drawn with the round radius", () => {
  const rule = uiCss.match(/\.ae-monogram \{([^}]*)\}/)?.[1] ?? "";
  expect(rule).toContain("border-radius: var(--radius-round);");
});
