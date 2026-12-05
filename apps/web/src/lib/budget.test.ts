import { describe, expect, it } from "vitest";
import { budgetReport, monthEnd, monthsToYearEnd, taxYearStart, varianceLine } from "./budget";
import type { MovementRow } from "./ledger";

const sales = { id: "s", code: "4100", name: "Sales", type: "income" as const };
const rent = { id: "r", code: "5300", name: "Rent", type: "expense" as const };
const fuel = { id: "f", code: "5400", name: "Freight", type: "expense" as const };
const move = (id: string, code: string, type: MovementRow["account_type"], debit: number, credit: number): MovementRow => ({
  account_id: id, account_code: code, account_name: code, account_type: type, debit_paisa: debit, credit_paisa: credit,
});

describe("variance", () => {
  it("calls more income better and more spending worse", () => {
    expect(varianceLine(sales, 1_000, 1_200)).toMatchObject({ variance: 200, better: true, share: 0.2 });
    expect(varianceLine(sales, 1_000, 900)).toMatchObject({ variance: -100, better: false });
    expect(varianceLine(rent, 1_000, 1_100)).toMatchObject({ variance: 100, better: false, share: 0.1 });
    expect(varianceLine(rent, 1_000, 1_000)).toMatchObject({ variance: 0, better: true });
  });

  it("has no share without a budget, and no verdict with nothing at all", () => {
    expect(varianceLine(rent, 0, 500)).toMatchObject({ share: null, better: false });
    expect(varianceLine(rent, 0, 0).better).toBeNull();
  });
});

describe("budget report", () => {
  it("compares each account and works out the profit", () => {
    const report = budgetReport(
      [fuel, rent, sales],
      [
        { account_id: "s", amount_paisa: 10_000 },
        { account_id: "r", amount_paisa: 2_000 },
        { account_id: "r", amount_paisa: 2_000 },
      ],
      [
        move("s", "4100", "income", 0, 12_000),
        move("s", "4100", "income", 500, 0),
        move("r", "5300", "expense", 4_000, 0),
        move("f", "5400", "expense", 300, 0),
        move("bank", "1110", "asset", 12_000, 4_300),
      ],
    );
    expect(report.income.map((l) => [l.code, l.budget, l.actual, l.variance])).toEqual([["4100", 10_000, 11_500, 1_500]]);
    expect(report.expense.map((l) => [l.code, l.budget, l.actual])).toEqual([
      ["5300", 4_000, 4_000],
      ["5400", 0, 300],
    ]);
    expect(report.totals.profit).toEqual({ budget: 6_000, actual: 7_200, variance: 1_200 });
  });

  it("leaves out accounts with neither a budget nor an actual", () => {
    expect(budgetReport([sales, rent], [], []).income).toEqual([]);
  });
});

describe("months", () => {
  it("knows the tax year and month ends", () => {
    expect(taxYearStart("2026-10-01")).toBe("2026-07-01");
    expect(taxYearStart("2027-03-01")).toBe("2026-07-01");
    expect(monthEnd("2027-02-01")).toBe("2027-02-28");
    expect(monthEnd("2026-12-01")).toBe("2026-12-31");
  });

  it("counts the months left in the tax year", () => {
    expect(monthsToYearEnd("2026-07-01")).toBe(12);
    expect(monthsToYearEnd("2026-12-01")).toBe(7);
    expect(monthsToYearEnd("2027-01-01")).toBe(6);
    expect(monthsToYearEnd("2027-06-01")).toBe(1);
  });
});
