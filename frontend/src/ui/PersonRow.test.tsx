import { render, screen } from "@testing-library/react";

import { Chip, PersonRow } from "./index";

test("a person row shows the name's monogram beside the name", () => {
  render(<PersonRow name="Dana Ortiz" />);
  const mark = screen.getByText("DO");
  expect(mark).toHaveClass("ae-monogram");
  expect(mark).toHaveAttribute("aria-hidden", "true");
  expect(screen.getByText("Dana Ortiz")).toHaveClass("ae-person-name");
});

test("a second line sits under the name only when given", () => {
  const { rerender, container } = render(<PersonRow name="Dana Ortiz" />);
  expect(container.querySelector(".ae-person-role")).toBeNull();
  rerender(<PersonRow name="Dana Ortiz" role="Owner · goes last" />);
  expect(screen.getByText("Owner · goes last")).toHaveClass("ae-person-role");
});

test("the viewer's own row says (you) after the name, and keeps the name's monogram", () => {
  render(<PersonRow name="Dana Ortiz" you />);
  expect(screen.getByText("Dana Ortiz (you)")).toHaveClass("ae-person-name");
  expect(screen.getByText("DO")).toHaveClass("ae-monogram");
});

test("a tag sits at the row's end only when given", () => {
  const { rerender, container } = render(<PersonRow name="Dana Ortiz" />);
  expect(container.querySelector(".ae-person-tag")).toBeNull();
  rerender(<PersonRow name="Dana Ortiz" tag={<Chip level="owner">Owner · goes last</Chip>} />);
  expect(screen.getByText("Owner · goes last").parentElement).toHaveClass("ae-person-tag");
});
