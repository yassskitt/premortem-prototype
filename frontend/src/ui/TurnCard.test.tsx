import { render, screen, within } from "@testing-library/react";

import { Piece } from "./Piece";
import { TurnCard } from "./TurnCard";

test("the card names the speaker and quotes their piece", () => {
  render(<TurnCard name="Ben" text="We hired late" status="Choosing a note…" />);
  const card = screen.getByRole("region", { name: "Speaking: Ben" });
  expect(within(card).getByRole("heading", { name: "Ben" })).toHaveClass("ae-turncard-name");
  expect(within(card).getByText("We hired late").tagName).toBe("Q");
  expect(within(card).queryByText("Choosing a note…")).not.toBeInTheDocument();
});

test("without a piece the card shows the status line", () => {
  render(<TurnCard name="Ben" status="Choosing a note…" />);
  expect(screen.getByText("Choosing a note…")).toHaveClass("ae-turncard-wait");
});

test("a piece is quoted, after its author", () => {
  const { container } = render(<Piece text="We hired late" author="Ben" />);
  expect(screen.getByText("We hired late").tagName).toBe("Q");
  expect(container.querySelector(".ae-piece-text")).toHaveTextContent(/^Ben: We hired late$/);
});
