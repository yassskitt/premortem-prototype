/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin in development: the browser talks to Vite, Vite forwards /api to Django.
    // The browser's Host is kept (a plain string target would rewrite it to localhost:8000),
    // so Django's CSRF check sees the Origin match the Host and needs no trusted-origins list.
    proxy: { "/api": { target: "http://localhost:8000", changeOrigin: false } },
    // A busy port is an error, so the address printed at startup is the one in use.
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    pool: "vmForks",
    globals: true,
    setupFiles: ["./src/setupTests.ts"],
    // Tests read the stylesheets under src as text; Vitest blanks CSS files it is not told to process.
    css: { include: [/\/src\/.*\.css(?:$|\?)/] },
  },
});
