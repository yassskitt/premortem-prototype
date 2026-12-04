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
