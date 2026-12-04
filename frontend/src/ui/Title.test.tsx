import { render, screen } from "@testing-library/react";

import { Title } from "./Title";

test("the turn is the title's italic second half", () => {
  render(
    <Title kicker="Press day" turn="Then ask why." standfirst="Each of you may hold a piece of why.">
      Start from the headline.
    </Title>,
  );
  const title = screen.getByRole("heading", { level: 1, name: "Start from the headline. Then ask why." });
  expect(screen.getByText("Then ask why.")).toHaveClass("ae-turn");
  expect(screen.getByText("Press day")).toHaveClass("ae-kicker");
  expect(screen.getByText("Each of you may hold a piece of why.")).toHaveClass("ae-standfirst");
  expect(title).toHaveClass("ae-title");
});

test("lg and as set the size and the level", () => {
  render(
    <Title as="h2" size="lg">
      Alone, in silence
    </Title>,
  );
  expect(screen.getByRole("heading", { level: 2, name: "Alone, in silence" })).toHaveClass("ae-title", "ae-title-lg");
});
