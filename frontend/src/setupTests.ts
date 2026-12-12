import "@testing-library/jest-dom/vitest";
import { vi } from "vitest";

// jsdom has no layout, so it leaves scrollIntoView out.
Element.prototype.scrollIntoView = vi.fn();
