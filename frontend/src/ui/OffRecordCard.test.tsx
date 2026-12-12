import { render, screen } from "@testing-library/react";

import { OffRecordCard } from "./OffRecordCard";

test("the card says who sees the notes, then the privacy sentence word for word, in a paper box", () => {
  render(<OffRecordCard />);
  const sentence = screen.getByText("Unshared notes are deleted after the sharing round. Only the count is kept.");
  expect(sentence.closest(".ae-offrecord")).toHaveClass("ae-paper");
  const lines = Array.from(sentence.parentElement!.children).map((line) => line.textContent);
  expect(lines).toEqual([
    "Only you can see these.",
    "On your turn, choose what goes on the record.",
    "Unshared notes are deleted after the sharing round. Only the count is kept.",
  ]);
});
