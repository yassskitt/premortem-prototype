import { fireEvent, render, screen } from "@testing-library/react";

import { Choices } from "./Choices";

const RESPONSES = [
  { value: false, label: "Fix it" },
  { value: true, label: "Accept the risk" },
];

test("a named radio group with the chosen value checked", () => {
  render(<Choices label="Response" choices={RESPONSES} value={true} onChange={() => {}} />);
  const group = screen.getByRole("radiogroup", { name: "Response" });
  expect(group).toHaveClass("ae-choices");
  expect(screen.getByRole("radio", { name: "Fix it" })).toHaveAttribute("aria-checked", "false");
  expect(screen.getByRole("radio", { name: "Accept the risk" })).toHaveAttribute("aria-checked", "true");
});

test("nothing chosen leaves every choice unchecked", () => {
  render(<Choices label="Response" choices={RESPONSES} value={undefined} onChange={() => {}} />);
  for (const radio of screen.getAllByRole("radio")) expect(radio).toHaveAttribute("aria-checked", "false");
});

test("choosing another value reports it; the current one reports nothing", () => {
  const onChange = vi.fn();
  render(<Choices label="Response" choices={RESPONSES} value={false} onChange={onChange} />);
  fireEvent.click(screen.getByRole("radio", { name: "Fix it" }));
  expect(onChange).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("radio", { name: "Accept the risk" }));
  expect(onChange).toHaveBeenCalledWith(true);
});

test("compact pills take a per-choice name and the group can be named by another element", () => {
  render(
    <>
      <p id="q">Said everything?</p>
      <Choices
        compact
        labelledBy="q"
        choices={[1, 2].map((n) => ({ value: n, label: n, ariaLabel: `${n} of 5` }))}
        value={undefined}
        onChange={() => {}}
      />
    </>,
  );
  expect(screen.getByRole("radiogroup", { name: "Said everything?" })).toHaveClass("ae-choices", "ae-choices-compact");
  expect(screen.getByRole("radio", { name: "2 of 5" })).toHaveTextContent("2");
});
