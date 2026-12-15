import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, vi } from "vitest";

// jsdom has no layout, so it leaves scrollIntoView out.
Element.prototype.scrollIntoView = vi.fn();

// The tab's own title, as index.html sets it, so a test sees what a page changes it to.
beforeEach(() => {
  document.title = "Premortem Panel";
});

// Every test starts on real timers with nothing stubbed, whatever the one before it did.
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});
