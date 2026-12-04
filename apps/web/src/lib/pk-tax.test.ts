import { describe, expect, it } from "vitest";
import { computeReturn, maskCnic, slabTax, taxpayerMessage, wealthCheck } from "./pk-tax";

const Rs = (rupees: number) => rupees * 100;
const base = { taxYear: 2026 as const, salary: 0, bankProfit: 0, otherIncome: 0, credits: [] };

describe("slabTax, tax year 2026", () => {
  it.each([
    [600_000, 0],
    [1_200_000, 6_000],
    [2_200_000, 116_000],
    [2_500_000, 185_000], // 116,000 + 23% of 300,000
    [3_200_000, 346_000],
    [4_100_000, 616_000],
    [5_000_000, 931_000], // 616,000 + 35% of 900,000
  ])("taxable salary Rs %i -> tax Rs %i", (income, tax) => {
    expect(slabTax(Rs(income), 2026)).toBe(Rs(tax));
  });

  it("rounds down to a whole rupee", () => {
    expect(slabTax(Rs(600_050) + 50, 2026)).toBe(Rs(0)); // 1% of Rs 50.50 is Rs 0.505
    expect(slabTax(Rs(600_150), 2026)).toBe(Rs(1));
  });
});

describe("computeReturn", () => {
  it("adds the 9% surcharge only above Rs 1 crore", () => {
    const r = computeReturn({ ...base, salary: Rs(12_000_000) });
    expect(r.slabTax).toBe(Rs(3_381_000));
    expect(r.surcharge).toBe(Rs(304_290));
    expect(computeReturn({ ...base, salary: Rs(10_000_000) }).surcharge).toBe(0);
  });

  it("taxes bank profit at 20% on its own", () => {
    const r = computeReturn({ ...base, salary: Rs(1_200_000), bankProfit: Rs(100_000) });
    expect(r.bankProfitTax).toBe(Rs(20_000));
    expect(r.taxableIncome).toBe(Rs(1_200_000));
    expect(r.totalTax).toBe(Rs(26_000));
  });

  it("claims the lower amount when the certificate and IRIS disagree, and shows the difference", () => {
    const r = computeReturn({
      ...base,
      salary: Rs(2_500_000),
      credits: [
        { section: "149", label: "Salary", perCertificate: Rs(185_000), perIris: Rs(170_000) },
        { section: "236", label: "Phone", perCertificate: Rs(3_000), perIris: null },
      ],
    });
    expect(r.creditsClaimed).toBe(Rs(173_000));
    expect(r.mismatches).toEqual([{ section: "149", label: "Salary", perCertificate: Rs(185_000), perIris: Rs(170_000), difference: Rs(15_000) }]);
    expect(r.unconfirmed).toHaveLength(1);
    expect(r.balance).toBe(Rs(12_000));
  });

  it("shows a refund as a negative balance", () => {
    const r = computeReturn({ ...base, salary: Rs(1_200_000), credits: [{ section: "149", label: "Salary", perCertificate: Rs(10_000), perIris: Rs(10_000) }] });
    expect(r.balance).toBe(Rs(-4_000));
    expect(r.steps.at(-1)).toEqual({ label: "Refund due", amount: Rs(4_000) });
  });

  it("sends cases it does not cover to the CA", () => {
    expect(computeReturn({ ...base, salary: Rs(1_000_000), otherIncome: Rs(1) }).needsCa).toHaveLength(1);
    expect(computeReturn({ ...base, bankProfit: Rs(5_000_001) }).needsCa.length).toBeGreaterThan(0);
  });

  it("refuses amounts that are not whole, non-negative paisa", () => {
    expect(() => computeReturn({ ...base, salary: -1 })).toThrow(RangeError);
    expect(() => computeReturn({ ...base, salary: 0.5 })).toThrow(RangeError);
  });
});

describe("maskCnic", () => {
  it("keeps only the first five and last digit", () => {
    expect(maskCnic("35202-1234567-1")).toBe("35202-•••••••-1");
    expect(maskCnic("3520212345671")).toBe("35202-•••••••-1");
    expect(maskCnic("1234")).toBeNull();
  });
});

describe("wealthCheck", () => {
  it("is nil when start + income after tax - spending equals the end", () => {
    expect(wealthCheck({ opening: Rs(1_000_000), closing: Rs(2_500_000), income: Rs(2_500_000), tax: Rs(185_000), expenses: Rs(815_000) }))
      .toEqual({ expectedClosing: Rs(2_500_000), difference: 0 });
  });
  it("shows growth the income does not explain as a positive difference", () => {
    expect(wealthCheck({ opening: 0, closing: Rs(500_000), income: Rs(300_000), tax: 0, expenses: 0 }).difference).toBe(Rs(200_000));
  });
});

describe("taxpayerMessage", () => {
  it("never includes more than the totals", () => {
    const m = taxpayerMessage({ name: "Ayesha", taxYear: 2026, totalTax: "Rs 185,000", deducted: "Rs 173,000", balance: Rs(12_000), balanceText: "Rs 12,000" });
    expect(m).toContain("Mazeed jama karwana hai: Rs 12,000.");
    expect(m).not.toMatch(/\d{5}-/);
  });
});
