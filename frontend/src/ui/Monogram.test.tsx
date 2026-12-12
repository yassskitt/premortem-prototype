import { render, screen, within } from "@testing-library/react";

import { initials } from "./Monogram";
import { TurnCard } from "./TurnCard";

test("a monogram is the first letters of the first and last words, upper-cased", () => {
  expect(initials("ben")).toBe("B");
  expect(initials("Mary Ann  de Vries")).toBe("MV");
  expect(initials("Ana Lopez")).toBe("AL");
});

test("an accented or non-Latin initial stays whole", () => {
  expect(initials("élodie Ørsted")).toBe("ÉØ");
  expect(initials("𝒜da Ng")).toBe("𝒜N");
  expect(initials("山田 太郎")).toBe("山太");
});

test("the turn card shows the speaker's monogram in a circle beside the name", () => {
  render(<TurnCard name="Ben Ode" kicker="Now on the record" />);
  const card = screen.getByRole("region", { name: "Speaking: Ben Ode" });
  const mark = within(card).getByText("BO");
  expect(mark).toHaveClass("ae-monogram");
  expect(mark).toHaveAttribute("aria-hidden", "true");
  expect(mark.nextElementSibling).toBe(within(card).getByRole("heading", { name: "Ben Ode" }));
  expect(within(card).getByText("Now on the record")).toBeInTheDocument();
});
