import { describe, expect, it } from "vitest";
import { type Forecast, buildForecast, lastWeek, receivableWeek } from "./forecast";

const wk = (f: Forecast, i: number) => {
  const w = f.weeks[i];
  if (!w) throw new Error(`no week ${i}`);
  return w;
};

const base = { today: "2026-11-24", openingCash: 1_000_000, receivables: [], payables: [], monthlyRegularCosts: 0 };

describe("receivableWeek", () => {
  it("collects a receivable in the week it falls due, two weeks later in the worst case", () => {
    expect(receivableWeek(0, "base")).toBe(0);
    expect(receivableWeek(10, "base")).toBe(1);
    expect(receivableWeek(10, "worst")).toBe(3);
  });

  it("treats overdue receivables by how late they are", () => {
    expect(receivableWeek(-10, "base")).toBe(0);
    expect(receivableWeek(-45, "base")).toBe(3);
    expect(receivableWeek(-120, "base")).toBeNull();
    expect(receivableWeek(-120, "best")).toBe(0);
    expect(receivableWeek(-45, "worst")).toBe(5);
  });

  it("leaves out anything due after the 13 weeks", () => {
    expect(receivableWeek(91, "base")).toBeNull();
    expect(receivableWeek(90, "base")).toBe(12);
  });
});

describe("buildForecast", () => {
  it("keeps the opening balance when nothing moves", () => {
    const f = buildForecast(base);
    expect(f.weeks).toHaveLength(13);
    expect(wk(f, 0).start).toBe("2026-11-24");
    expect(wk(f, 0).end).toBe("2026-11-30");
    expect(lastWeek(f).closing.base).toBe(1_000_000);
  });

  it("adds receivables, takes off bills and regular costs, and balances exactly", () => {
    const f = buildForecast({
      ...base,
      receivables: [{ counterparty: "A", dueDate: "2026-12-01", outstanding: 500_000 }],
      payables: [
        { counterparty: "B", dueDate: "2026-11-01", outstanding: 200_000 },
        { counterparty: "C", dueDate: "2026-12-10", outstanding: 100_000 },
      ],
      monthlyRegularCosts: 520_000, // 120,000 a week
    });
    expect(wk(f, 0).outflow.base).toBe(200_000 + 120_000); // overdue bill paid in week 1
    expect(wk(f, 1).inflow.base).toBe(500_000);
    expect(wk(f, 3).inflow.worst).toBe(400_000); // two weeks late, four fifths
    expect(wk(f, 0).outflow.worst).toBe(200_000 + 132_000);
    for (const s of ["base", "best", "worst"] as const) {
      const t = f.totals[s];
      expect(lastWeek(f).closing[s]).toBe(1_000_000 + t.inflow - t.outflow);
    }
  });

  it("reports the lowest balance and the week it happens", () => {
    const f = buildForecast({ ...base, monthlyRegularCosts: 520_000 });
    expect(f.lowest.base).toEqual({ amount: 1_000_000 - 13 * 120_000, week: 13 });
  });

  it("counts very late receivables only in the best case", () => {
    const f = buildForecast({ ...base, receivables: [{ counterparty: "A", dueDate: "2026-07-01", outstanding: 300_000 }] });
    expect(f.doubtful).toBe(300_000);
    expect(f.totals.best.inflow).toBe(300_000);
    expect(f.totals.base.inflow).toBe(0);
  });

  it("keeps the weekly figures in whole rupees", () => {
    const f = buildForecast({ ...base, monthlyRegularCosts: 84_118_333, receivables: [{ counterparty: "A", dueDate: "2026-11-25", outstanding: 1_234_567 }] });
    for (const w of f.weeks) expect(w.outflow.base % 100).toBe(0);
    expect(wk(f, 2).inflow.worst % 100).toBe(0);
  });

  it("refuses amounts that are not whole paisa", () => {
    expect(() => buildForecast({ ...base, openingCash: 10.5 })).toThrow(RangeError);
  });
});
