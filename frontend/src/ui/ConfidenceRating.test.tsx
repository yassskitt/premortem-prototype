import { fireEvent, render, screen } from "@testing-library/react";

import { ConfidenceRating } from "./ConfidenceRating";

test("the slider is labelled and reads out its percent and word", () => {
  render(<ConfidenceRating id="c" label="How likely is this plan to succeed?" value={70} onChange={() => {}} />);
  const slider = screen.getByRole("slider", { name: "How likely is this plan to succeed?" });
  expect(slider).toHaveValue("70");
  expect(slider).toHaveAttribute("aria-valuetext", "70 percent, Likely");
  expect(document.querySelector(".ae-confidence-figure")).toHaveTextContent("70%");
  expect(document.querySelector(".ae-confidence-word")).toHaveTextContent("Likely");
});

test("moving the slider reports the new percent", () => {
  const onChange = vi.fn();
  render(<ConfidenceRating id="c" label="Confidence" value={50} onChange={onChange} />);
  fireEvent.change(screen.getByRole("slider"), { target: { value: "15" } });
  expect(onChange).toHaveBeenCalledWith(15);
});
