/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  server: {
    // Same-origin in development: the browser talks to Vite, Vite forwards /api to Django.
    proxy: { "/api": "http://localhost:8000" },
    // A busy port is an error, so the address printed at startup is the one in use.
    strictPort: true,
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/setupTests.ts"],
    // Tests read tokens.css as text; Vitest blanks CSS files it is not told to process.
    css: { include: [/tokens\.css/] },
  },
});
