import { render, screen } from "@testing-library/react";

import { Button } from "./Button";

test("primary is the accent action, and arrow appends →", () => {
  render(
    <Button variant="primary" arrow>
      Run session
    </Button>,
  );
  const button = screen.getByRole("button", { name: "Run session" });
  expect(button).toHaveTextContent("Run session→");
  expect(button).toHaveClass("ae-btn", "ae-btn-primary");
  expect(button).toHaveAttribute("type", "button");
});

test("a button without a variant is the secondary outline, and keeps the type it is given", () => {
  render(<Button type="submit">Save</Button>);
  const button = screen.getByRole("button", { name: "Save" });
  expect(button).toHaveClass("ae-btn-secondary");
  expect(button).not.toHaveClass("ae-btn-primary");
  expect(button).toHaveAttribute("type", "submit");
});

test("href renders a link", () => {
  render(<Button href="/screen/abc/">Open the screen</Button>);
  expect(screen.getByRole("link", { name: "Open the screen" })).toHaveAttribute("href", "/screen/abc/");
});
