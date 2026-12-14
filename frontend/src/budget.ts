// The size and complexity budget that budget.test.ts holds the frontend to.

export const MAX_COMPLEXITY = 20;
export const MAX_FILE_LINES = 1110;

// Code over budget, each capped at today's figure. An entry may only go down, and is removed
// once its code is within budget. Functions are keyed "file:name", files by their path under src.
export const COMPLEXITY_EXCEPTIONS: Record<string, number> = {
  "Console.tsx:PressDayConsole": 80,
  "Phone.tsx:Joined": 37,
  "SharedScreen.tsx:SharedScreen": 30,
};

export const FILE_LINE_EXCEPTIONS: Record<string, number> = {
  "Console.test.tsx": 1486,
  "Phone.test.tsx": 1181,
};
