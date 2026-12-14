import { render, screen } from "@testing-library/react";

import { Button } from "./Button";
import { CheckRow } from "./CheckRow";

test("a row shows its chip, title, hint, action and id", () => {
  const { container } = render(
    <CheckRow level="needed" title="Mark the owner" hint="Before writing ends" checkId="L4" action={<Button variant="fix">Add it</Button>} />,
  );
  expect(screen.getByText("Needed")).toHaveClass("ae-chip-needed");
  expect(screen.getByText("Mark the owner")).toHaveClass("ae-check-title");
  expect(screen.getByText("Before writing ends")).toHaveClass("ae-check-hint");
  expect(screen.getByRole("button", { name: "Add it" })).toBeInTheDocument();
  expect(screen.getByText("L4")).toHaveClass("ae-check-id");
  expect(container.firstChild).toHaveClass("ae-check", "ae-check-needed");
});

test.each([
  ["needed", true],
  ["hold", true],
  ["acked", false],
  ["note", false],
  ["clear", false],
  ["wait", false],
] as const)("a %s row sits in the paper box: %s", (level, boxed) => {
  const { container } = render(<CheckRow level={level} title="A check" />);
  if (boxed) expect(container.firstChild).toHaveClass("ae-check-boxed");
  else expect(container.firstChild).not.toHaveClass("ae-check-boxed");
});

test("a banner puts every level in the paper box", () => {
  const { container } = render(<CheckRow level="note" title="Over time" banner />);
  expect(container.firstChild).toHaveClass("ae-check-boxed", "ae-check-banner");
});

test("without a hint, action or id, the row has only its chip and title", () => {
  const { container } = render(<CheckRow level="note" title="Over time" />);
  expect(container.querySelector(".ae-check-hint")).toBeNull();
  expect(container.querySelector(".ae-check-action")).toBeNull();
  expect(container.querySelector(".ae-check-id")).toBeNull();
});
