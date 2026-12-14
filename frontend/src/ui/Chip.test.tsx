import { render, screen } from "@testing-library/react";

import { Chip } from "./Chip";

test.each([
  ["needed", "Needed"],
  ["hold", "Hold"],
  ["acked", "Ack’d"],
  ["wait", "—"],
  ["note", "Note"],
  ["clear", "✓"],
  ["ai", "Suggested edit · AI"],
] as const)("a %s chip says %s", (level, word) => {
  render(<Chip level={level} />);
  expect(screen.getByText(word)).toHaveClass("ae-chip", `ae-chip-${level}`);
});

test("a chip's own words replace the level's word", () => {
  render(<Chip level="needed">Lead story</Chip>);
  expect(screen.getByText("Lead story")).toHaveClass("ae-chip-needed");
  expect(screen.queryByText("Needed")).not.toBeInTheDocument();
});
