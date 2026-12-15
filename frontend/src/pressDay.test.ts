import { canLock, icsFile, nextEditions, roomMessage, scheduleChecks, timeRange, weekdayDay } from "./pressDay";

const AT = { commit: "2027-01-15", now: "2026-10-16", n: 6, budget: 55, practice: "done" as const };
const draft = (date: string, minutes = 60, acked = { gap: null as string | null, length: null as string | null }) => ({
  date,
  minutes,
  acked,
});
const levels = (date: string, minutes = 60, acked = { gap: null as string | null, length: null as string | null }) =>
  scheduleChecks(draft(date, minutes, acked), AT).map((c) => `${c.id} ${c.level}`);

test("a time range names am/pm once when both ends share it, and on both when they don't", () => {
  expect(timeRange("10:00", 60)).toBe("10:00–11:00am");
  expect(timeRange("11:30", 60)).toBe("11:30am–12:30pm");
  expect(timeRange("13:15", 45)).toBe("1:15–2:00pm");
  expect(timeRange("00:00", 90)).toBe("12:00–1:30am");
});

test("a date reads as the design writes it", () => {
  expect(weekdayDay("2026-12-03")).toBe("Thu, Dec 3");
});

test("the room's message carries this pre-mortem's values", () => {
  expect(
    roomMessage({
      name: "Usage-based pricing launch",
      date: "2026-12-03",
      start: "10:00",
      minutes: 60,
      facilitator: "Kitt",
      edition: "2027-04-01",
      commit: "2027-01-15",
    }),
  ).toBe(
    "Pre-mortem: usage-based pricing launch\n" +
      "Thu, Dec 3, 10:00–11:00am (60 min) · Kitt is facilitating\n" +
      "We’ll imagine it’s April and the usage-based pricing launch failed, then put the pieces together before we commit on Jan 15. Bring your phone. No account or prep needed.",
  );
});

test("the calendar file starts at the time as typed and lasts the length booked", () => {
  const ics = icsFile({ name: "Usage-based pricing launch", date: "2026-12-03", start: "10:00", minutes: 75, description: "a, b; c\nd" });
  const lines = ics.split("\r\n");
  expect(lines).toContain("DTSTART:20261203T100000");
  expect(lines).toContain("DURATION:PT75M");
  expect(lines).toContain("SUMMARY:Pre-mortem: usage-based pricing launch");
  expect(lines).toContain("DESCRIPTION:a\\, b\\; c\\nd");
  expect(lines[0]).toBe("BEGIN:VCALENDAR");
});

test("the next editions are dated from press day, the commitment and the edition date", () => {
  expect(nextEditions("2026-12-03", "2027-01-15", "2027-04-01")).toBe(
    "Set from press day: follow-ups by Dec 4, a follow-up edition on Dec 17, go/no-go on Jan 1, and edition day on Apr 1.",
  );
});

test("S1 waits for a date and refuses the past and the commitment date on", () => {
  expect(levels("")[0]).toBe("S1 wait");
  expect(levels("2026-10-15")[0]).toBe("S1 needed");
  expect(levels("2027-01-15")[0]).toBe("S1 needed");
  expect(levels("2026-12-03")[0]).toBe("S1 clear");
  expect(canLock(scheduleChecks(draft(""), AT))).toBe(false);
  expect(canLock(scheduleChecks(draft("2027-01-15"), AT))).toBe(false);
});

test("S2 holds at 13 days and clears at 14, and an acknowledged reason opens the gate", () => {
  expect(levels("2027-01-01")[1]).toBe("S2 clear");
  expect(levels("2027-01-02")[1]).toBe("S2 hold");
  expect(canLock(scheduleChecks(draft("2027-01-02"), AT))).toBe(false);
  const acked = scheduleChecks(draft("2027-01-02", 60, { gap: "Board moved", length: null }), AT);
  expect(acked[1]).toMatchObject({ level: "acked", hint: "Your reason: Board moved" });
  expect(canLock(acked)).toBe(true);
});

test("S3 holds one minute under the budget and clears at it", () => {
  expect(scheduleChecks(draft("2026-12-03", 45), { ...AT, budget: 46 })[2]).toMatchObject({
    level: "hold",
    title: "45 min is short for 6 people",
    hint: "Budget is 46. The correction gets squeezed first.",
  });
  expect(scheduleChecks(draft("2026-12-03", 45), { ...AT, budget: 45 })[2]).toMatchObject({
    level: "clear",
    hint: "45 min booked, 45 needed.",
  });
});

test("F2 is a Note when practice was skipped, and never closes the gate", () => {
  const skipped = scheduleChecks(draft("2026-12-03"), { ...AT, practice: "skipped" });
  expect(skipped[3]).toMatchObject({ id: "F2", level: "note" });
  expect(canLock(skipped)).toBe(true);
  expect(levels("2026-12-03")[3]).toBe("F2 clear");
});
