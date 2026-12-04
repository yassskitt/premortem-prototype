import { render, screen } from "@testing-library/react";

import { OffRecordCard } from "./OffRecordCard";

test("the card says the privacy sentence word for word, in a paper box", () => {
  render(<OffRecordCard />);
  const sentence = screen.getByText("Unshared notes are deleted after the sharing round. Only the count is kept.");
  expect(sentence.closest(".ae-offrecord")).toHaveClass("ae-paper");
  expect(sentence.closest(".ae-offrecord")).toHaveTextContent(
    /^✕ Unshared notes are deleted after the sharing round\. Only the count is kept\.$/,
  );
});
