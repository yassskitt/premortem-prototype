import { render } from "@testing-library/react";

import indexHtml from "../index.html?raw";
import { tabTitle, useTabTitle } from "./title";

function Titled({ title }: { title: string | undefined }) {
  useTabTitle(title);
  return null;
}

beforeEach(() => {
  document.title = "Premortem Panel";
});

test("the tab shows the title while it is set, and gets its own back after", () => {
  const { rerender, unmount } = render(<Titled title="Screen · Q3 pricing" />);
  expect(document.title).toBe("Screen · Q3 pricing");

  rerender(<Titled title="Screen · Q4 pricing" />);
  expect(document.title).toBe("Screen · Q4 pricing");

  rerender(<Titled title={undefined} />);
  expect(document.title).toBe("Premortem Panel");

  rerender(<Titled title="Screen · Q4 pricing" />);
  unmount();
  expect(document.title).toBe("Premortem Panel");
});

test("no title leaves the tab's own", () => {
  render(<Titled title={undefined} />);
  expect(document.title).toBe("Premortem Panel");
});

test("a title joins its parts with the separator and drops empty ones", () => {
  expect(tabTitle("Console", "Off the record", "Q3 pricing")).toBe("Console · Off the record · Q3 pricing");
  expect(tabTitle("Console", "Off the record", " ")).toBe("Console · Off the record");
  expect(tabTitle("")).toBeUndefined();
});

test("the page's own title, which every surface falls back to, is the app's name", () => {
  expect(indexHtml).toContain("<title>Premortem Panel</title>");
});
