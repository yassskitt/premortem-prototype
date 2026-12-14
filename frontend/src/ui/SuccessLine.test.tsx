import { render, screen } from "@testing-library/react";

import { SuccessLine } from "./SuccessLine";

test("dim by default: a dim kicker over the line as story", () => {
  render(<SuccessLine>Ten teams sign up</SuccessLine>);
  expect(screen.getByText("Success looks like")).toHaveClass("ae-kicker", "ae-kicker-dim");
  expect(screen.getByText("Ten teams sign up")).toHaveClass("story");
});

test("ink: an ink kicker over a plain line", () => {
  render(<SuccessLine tone="ink">Ten teams sign up</SuccessLine>);
  expect(screen.getByText("Success looks like")).toHaveClass("ae-kicker", "ae-kicker-ink");
  expect(screen.getByText("Ten teams sign up")).not.toHaveClass("story");
});
