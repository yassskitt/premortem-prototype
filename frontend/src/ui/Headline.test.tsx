import { render, screen } from "@testing-library/react";

import { Headline } from "./Headline";

test("the failure headline is the decision's name and fails", () => {
  render(<Headline name="Launch in April" line="It's April. It failed." />);
  const headline = screen.getByRole("heading", { level: 1, name: "Launch in April fails" });
  expect(headline).toHaveClass("ae-headline-text");
  expect(headline).not.toHaveClass("ae-headline-revised");
  expect(screen.getByText("It's April. It failed.")).toHaveClass("ae-headline-line");
});

test("read aloud, the headline is a paragraph", () => {
  render(<Headline name="Launch in April" as="p" />);
  expect(screen.queryByRole("heading")).not.toBeInTheDocument();
  expect(screen.getByText("Launch in April fails").tagName).toBe("P");
});

test("corrected, the revised headline heads it and the failure headline is struck under it", () => {
  const { container } = render(<Headline name="Launch in April" revised="Plan revised before launch" />);
  const revised = screen.getByRole("heading", { name: "Plan revised before launch" });
  expect(revised).toHaveClass("ae-headline-revised");
  const struck = container.querySelector("del");
  expect(struck).toHaveTextContent(/^Launch in April fails$/);
  expect(revised.compareDocumentPosition(struck as Node) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getAllByRole("heading")).toHaveLength(1);
});

test("lg sizes it for the shared screen", () => {
  const { container } = render(<Headline name="Launch in April" size="lg" />);
  expect(container.firstChild).toHaveClass("ae-headline", "ae-headline-lg");
});

test("sm sizes it to sit inside a read-aloud script", () => {
  const { container } = render(<Headline name="Launch in April" as="p" size="sm" />);
  expect(container.firstChild).toHaveClass("ae-headline", "ae-headline-sm");
});
