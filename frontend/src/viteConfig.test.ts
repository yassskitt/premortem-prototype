import config from "../vite.config";

// Django's CSRF check trusts an Origin only when it matches the Host it receives. The browser's
// Origin is Vite's address, so the proxy has to pass the browser's Host through unchanged.
test("the dev server forwards /api to Django with the browser's Host", () => {
  expect(config.server?.proxy?.["/api"]).toEqual({
    target: "http://localhost:8000",
    changeOrigin: false,
  });
});
