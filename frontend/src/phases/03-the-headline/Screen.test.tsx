import { render, screen } from "@testing-library/react";

import { SharedScreen } from "../../SharedScreen";
import { phase, roomScreenApi, SCREEN_ROOM } from "../../testApi";

beforeEach(() => {
  document.title = "Premortem Panel";
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

test("in 03 the screen's writing time is the server's, not a fixed five minutes", async () => {
  roomScreenApi({ ...SCREEN_ROOM, phase: phase("03"), writing_seconds: 90 });
  render(<SharedScreen token="tok" />);

  expect(await screen.findByRole("region", { name: "Time" })).toHaveTextContent("1:30");
});
