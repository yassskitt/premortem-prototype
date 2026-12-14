import { render, screen } from "@testing-library/react";

import { PersonRow } from "./index";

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
