import type { Debrief } from "./debriefApi";
import { cameTrueLine, peopleOf, reminderFile } from "./editionDayModel";
import { DEBRIEF } from "./testApi";

const [lead, billing, ...rest] = DEBRIEF.items as [Debrief["items"][number], Debrief["items"][number], ...Debrief["items"]];
const D: Debrief = {
  ...DEBRIEF,
  items: [
    { ...lead, raised_by: [{ id: 3, name: "Sam" }, { id: 5, name: "Sam" }] },
    { ...billing, raised_by: [{ id: 3, name: "Sam" }] },
    ...rest,
  ],
};

test("one person behind two items is one entry, and two people with one name stay two", () => {
  expect(peopleOf(D, { "7": "yes", "8": "partly", "9": "no" })).toEqual([
    { id: 3, name: "Sam", items: [7, 8] },
    { id: 5, name: "Sam", items: [7] },
  ]);
  expect(peopleOf(D, { "7": "early", "8": "no" })).toEqual([]);
});

test("one person reads in the singular", () => {
  expect(cameTrueLine(1)).toMatch(/^One person raised a piece that came true, at least partly\./);
  expect(cameTrueLine(12)).toMatch(/^12 people raised pieces/);
});

test("the reminder falls a week from today, with its own UID", () => {
  const ics = reminderFile(DEBRIEF, 42, "https://x/e/", "2027-03-28", new Date(Date.UTC(2027, 2, 28, 9)));
  expect(ics).toContain("DTSTART;VALUE=DATE:20270404");
  expect(ics).toContain("UID:pre-mortem-42-edition-day-reminder@pre-mortem");
});
