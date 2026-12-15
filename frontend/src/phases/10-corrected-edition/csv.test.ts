import type { ConsoleState } from "../../api";
import { consoleData, printedState } from "../../testApi";
import { CSV_COLUMNS, csvFileName, csvRows, toCsv } from "./csv";

function printed(changes: Partial<ConsoleState> = {}): ConsoleState {
  return consoleData({ ...printedState(), ...changes });
}

const HEADER =
  "group,votes,rank,status,accepted_risk,fix,fix_owner,sign_to_watch,date,plan,success,edition_date,plan_owner,decision,confidence_before,confidence_after,said_everything_average\r\n";

test("the header names the item's columns, then the session's", () => {
  expect(toCsv([])).toBe(HEADER);
  expect(CSV_COLUMNS).toHaveLength(17);
});

test("with no items the file is the header alone", () => {
  expect(toCsv(csvRows(printed({ correction: { working: null, items: [], watch: [] } })))).toBe(HEADER);
});

test("the top items come in order, then the watch list, each with the session", () => {
  const state = printed({
    success: "Paying customers by May",
    correction: {
      working: null,
      items: [
        { id: 31, title: "Hiring", pieces: [], fix: "Hire in January", accepted: false, owner: "Ana", owner_id: null, sign: "No offers", missing: [], votes: 5 },
        { id: 32, title: "The lease", pieces: [], fix: "Cheaper to wait", accepted: true, owner: "Dee", owner_id: null, sign: "Rent up", missing: [], votes: 3 },
      ],
      watch: [{ id: 40, rank: 4, title: "Metering", sign: "Credits over 2%", votes: 2 }],
    },
    closing: {
      ...printedState().closing!,
      call: "modify",
      owner_name: "Ana",
      totals: {
        confidence: { before: "71", after: "52", scale: 100, of: 5, shift: -19 },
        said_everything: { average: "3.8", yes: null, of: 5, asked: 6 },
      },
    },
  });
  const session = ["2027-04-01", "Launch in April", "Paying customers by May", "2027-04-01", "Ana", "Modify", "71", "52", "3.8"];
  expect(csvRows(state).map((row) => row.map((cell) => (cell === null ? "" : String(cell))))).toEqual([
    ["Hiring", "5", "1", "in_correction", "false", "Hire in January", "Ana", "No offers", ...session],
    ["The lease", "3", "2", "in_correction", "true", "Cheaper to wait", "Dee", "Rent up", ...session],
    ["Metering", "2", "4", "watch_list", "false", "", "", "Credits over 2%", ...session],
  ]);
});

test("a total over too few, no owner and no call are empty cells", () => {
  const state = printed({
    closing: { ...printedState().closing!, call: null, owner_name: null, totals: { confidence: null, said_everything: null } },
  });
  const line = toCsv(csvRows(state)).split("\r\n")[1]!;
  expect(line.endsWith(",2027-04-01,,,,,")).toBe(true);
});

test("cells are quoted as RFC 4180 has it", () => {
  expect(toCsv([["a,b", 'say "hi"', "two\nlines", "plain", 3, true, null]]).split("\r\n")[1]).toBe(
    '"a,b","say ""hi""","two\nlines",plain,3,true,',
  );
});

test.each(["=SUM(A1)", "+1", "-1", "@cmd"])("a cell starting like a formula, %s, is kept as text", (text) => {
  expect(toCsv([[text]]).split("\r\n")[1]).toBe(`'${text}`);
});

test("a formula that also needs quoting is guarded inside the quotes", () => {
  expect(toCsv([['=HYPERLINK("x")']]).split("\r\n")[1]).toBe(`"'=HYPERLINK(""x"")"`);
});

test("the file is named by the press day and its printed date", () => {
  expect(csvFileName(printed({ id: 12, printed_at: "2027-04-01T18:30:00+00:00" }))).toBe("premortem_12_2027-04-01.csv");
});
