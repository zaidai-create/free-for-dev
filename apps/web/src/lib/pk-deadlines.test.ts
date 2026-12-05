import { describe, expect, it } from "vitest";
import { addMonths, deadlineState, standardDeadlines, taxYearOf } from "./pk-deadlines";

describe("dates", () => {
  it("adds months and keeps the day inside the month", () => {
    expect(addMonths("2026-12-05", 3)).toBe("2027-03-05");
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    expect(addMonths("2028-01-31", 1)).toBe("2028-02-29");
    expect(addMonths("2026-12-01", -1)).toBe("2026-11-01");
  });

  it("knows the tax year: July to June, named by the June", () => {
    expect(taxYearOf("2026-06-30")).toBe(2026);
    expect(taxYearOf("2026-07-01")).toBe(2027);
  });
});

describe("standard deadlines", () => {
  it("puts each month's sales tax on the 10th, 15th and 18th of the next month", () => {
    const list = standardDeadlines("2026-12-05", 1, ["st_annex_c", "st_payment", "st_return"]);
    expect(list.map((d) => [d.due_date, d.title])).toEqual([
      ["2026-12-10", "Sales tax Annex-C for November 2026"],
      ["2026-12-15", "Sales tax payment for November 2026"],
      ["2026-12-18", "Sales tax return for November 2026"],
    ]);
    expect(list.every((d) => d.source.startsWith("FBR"))).toBe(true);
  });

  it("leaves out dates already past and dates after the range", () => {
    const list = standardDeadlines("2026-12-16", 1, ["st_payment", "st_return"]);
    expect(list.map((d) => d.due_date)).toEqual(["2026-12-18", "2027-01-15"]);
  });

  it("gives the four advance tax instalments with their tax year", () => {
    const list = standardDeadlines("2026-07-01", 12, ["advance_tax"]);
    expect(list.map((d) => [d.due_date, d.title])).toEqual([
      ["2026-09-25", "Advance tax (s.147), tax year 2027, instalment 1 of 4"],
      ["2026-12-25", "Advance tax (s.147), tax year 2027, instalment 2 of 4"],
      ["2027-03-25", "Advance tax (s.147), tax year 2027, instalment 3 of 4"],
      ["2027-06-15", "Advance tax (s.147), tax year 2027, instalment 4 of 4"],
    ]);
    expect(list[0]?.source).toContain("check with your CA");
  });

  it("files individuals by 30 September and companies by 31 December", () => {
    expect(standardDeadlines("2026-07-01", 6, ["it_return_individual"]).map((d) => [d.due_date, d.title])).toEqual([
      ["2026-09-30", "Income tax return, tax year 2026"],
    ]);
    expect(standardDeadlines("2026-12-05", 12, ["it_return_company"]).map((d) => [d.due_date, d.title])).toEqual([
      ["2026-12-31", "Income tax return, tax year 2026"],
    ]);
  });

  it("returns nothing for rules not asked for", () => {
    expect(standardDeadlines("2026-12-05", 12, [])).toEqual([]);
  });
});

describe("deadline state", () => {
  it("is overdue after the day, soon within a week, done once marked", () => {
    expect(deadlineState("2026-12-04", "2026-12-05", null)).toBe("overdue");
    expect(deadlineState("2026-12-05", "2026-12-05", null)).toBe("soon");
    expect(deadlineState("2026-12-12", "2026-12-05", null)).toBe("soon");
    expect(deadlineState("2026-12-13", "2026-12-05", null)).toBe("later");
    expect(deadlineState("2026-12-01", "2026-12-05", "2026-12-01T10:00:00Z")).toBe("done");
  });
});
