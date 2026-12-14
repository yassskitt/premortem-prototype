import { render, screen } from "@testing-library/react";

import { Field } from "./Field";

test("the label names the input, and the hint describes it", () => {
  render(<Field label="Your name" hint="Short. Used in headlines." defaultValue="" />);
  const input = screen.getByLabelText("Your name");
  expect(input.tagName).toBe("INPUT");
  expect(input).toHaveAccessibleDescription("Short. Used in headlines.");
  expect(input).not.toHaveAttribute("aria-invalid");
});

test("invalid marks the input and the field", () => {
  const { container } = render(<Field label="Your name" invalid defaultValue="" />);
  expect(screen.getByLabelText("Your name")).toHaveAttribute("aria-invalid", "true");
  expect(container.firstChild).toHaveAttribute("data-invalid", "true");
});

test("showCount shows the length against the limit", () => {
  render(<Field label="What does your team call it?" showCount maxLength={40} value="Launch" onChange={() => {}} />);
  expect(screen.getByText("6 / 40")).toHaveClass("ae-field-count");
});

test("multiline is a textarea, and display sets the display face", () => {
  const { container } = render(<Field label="The story" multiline display defaultValue="" />);
  expect(screen.getByLabelText("The story").tagName).toBe("TEXTAREA");
  expect(container.firstChild).toHaveClass("ae-field", "ae-field-display");
});

test("select is a list of choices under the same label and underline", () => {
  const { container } = render(
    <Field label="Lead story" select hint="Pick one." value="2" onChange={() => {}}>
      <option value="1">We hired late</option>
      <option value="2">Nobody tested</option>
    </Field>,
  );
  const select = screen.getByLabelText("Lead story");
  expect(select.tagName).toBe("SELECT");
  expect(select).toHaveValue("2");
  expect(select).toHaveAccessibleDescription("Pick one.");
  expect(container.firstChild).toHaveClass("ae-field");
});
