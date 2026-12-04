import { render, screen } from "@testing-library/react";

import { Kicker } from "./Kicker";
import { Masthead } from "./Masthead";

test("the masthead is the edition's name and date", () => {
  render(<Masthead date="Thursday, April 1, 2027" />);
  const banner = screen.getByRole("banner");
  expect(banner).toHaveClass("ae-masthead");
  expect(banner).toHaveTextContent("The Advance Edition");
  expect(screen.getByText("Thursday, April 1, 2027")).toHaveClass("ae-masthead-date");
});

test("a kicker is accent unless given a tone", () => {
  render(
    <>
      <Kicker>Press day</Kicker>
      <Kicker tone="dim">In the room</Kicker>
    </>,
  );
  expect(screen.getByText("Press day")).toHaveClass("ae-kicker");
  expect(screen.getByText("Press day")).not.toHaveClass("ae-kicker-dim");
  expect(screen.getByText("In the room")).toHaveClass("ae-kicker", "ae-kicker-dim");
});
