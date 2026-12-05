import { describe, expect, it } from "vitest";
import { type IncomeHeads, NO_HEADS, businessSlabTax, capitalGainPercent, computeReturn, headsSchema, maskCnic, slabTax, superTax, taxpayerMessage, wealthCheck } from "./pk-tax";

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

describe("every kind of taxpayer, tax year 2026 (Finance Act 2025 rate card)", () => {
  const heads = (over: Partial<IncomeHeads>): IncomeHeads => ({ ...NO_HEADS, ...over });

  it.each([
    [600_000, 0],
    [1_200_000, 90_000],
    [1_600_000, 170_000],
    [2_000_000, 290_000], // 170,000 + 30% of 400,000
    [3_200_000, 650_000],
    [5_600_000, 1_610_000],
    [10_000_000, 3_590_000], // 1,610,000 + 45% of 4,400,000
  ])("business slabs: Rs %i -> Rs %i", (income, tax) => {
    expect(businessSlabTax(Rs(income), 2026)).toBe(Rs(tax));
  });

  it("caps a professional firm's top band at 40%", () => {
    expect(businessSlabTax(Rs(10_000_000), 2026, true)).toBe(Rs(3_370_000));
  });

  it("uses the salaried slabs only while salary is more than 75% of taxable income", () => {
    const mostlySalary = computeReturn({ ...base, salary: Rs(2_000_000), heads: heads({ rentGross: Rs(600_000) }) });
    expect(mostlySalary.taxableIncome).toBe(Rs(2_600_000));
    expect(mostlySalary.slabTax).toBe(Rs(208_000)); // 116,000 + 23% of 400,000
    const moreRent = computeReturn({ ...base, salary: Rs(2_000_000), heads: heads({ rentGross: Rs(1_200_000), rentExpenses: Rs(200_000) }) });
    expect(moreRent.taxableIncome).toBe(Rs(3_000_000));
    expect(moreRent.slabTax).toBe(Rs(590_000)); // business slabs: 170,000 + 30% of 1,400,000
  });

  it("charges a firm 10% surcharge above Rs 1 crore", () => {
    const r = computeReturn({ ...base, kind: "aop", heads: heads({ businessProfit: Rs(12_000_000) }) });
    expect(r.slabTax).toBe(Rs(4_490_000));
    expect(r.surcharge).toBe(Rs(449_000));
    expect(computeReturn({ ...base, kind: "aop", salary: Rs(1) }).needsCa).toHaveLength(1);
  });

  it("taxes companies at 29%, small companies at 20%, and applies minimum tax on turnover", () => {
    const co = computeReturn({ ...base, kind: "company", heads: heads({ businessProfit: Rs(50_000_000) }) });
    expect(co.slabTax).toBe(Rs(14_500_000));
    expect(co.surcharge).toBe(0);
    expect(co.checks.join(" ")).toContain("113C");
    const small = computeReturn({ ...base, kind: "company", heads: heads({ businessProfit: Rs(50_000_000), companyKind: "small" }) });
    expect(small.totalTax).toBe(Rs(10_000_000));
    const turnover = computeReturn({ ...base, kind: "company", heads: heads({ businessProfit: Rs(50_000_000), turnover: Rs(2_000_000_000) }) });
    expect(turnover.minimumTax).toBe(Rs(25_000_000));
    expect(turnover.totalTax).toBe(Rs(25_000_000));
  });

  it("applies minimum tax to an individual only from Rs 10 crore of turnover", () => {
    const small = computeReturn({ ...base, heads: heads({ businessProfit: Rs(1_000_000), turnover: Rs(50_000_000) }) });
    expect(small.minimumTax).toBe(0);
    expect(small.totalTax).toBe(Rs(60_000)); // 15% of 400,000
    const big = computeReturn({ ...base, heads: heads({ businessProfit: Rs(1_000_000), turnover: Rs(150_000_000) }) });
    expect(big.totalTax).toBe(Rs(1_875_000));
  });

  it("adds super tax on the whole income above Rs 15 crore", () => {
    expect(superTax(Rs(150_000_000), 2026).tax).toBe(0);
    expect(superTax(Rs(300_000_000), 2026)).toEqual({ tax: Rs(7_500_000), percent: 2.5 });
    expect(superTax(Rs(320_000_000), 2026)).toEqual({ tax: Rs(11_200_000), percent: 3.5 });
    expect(superTax(Rs(600_000_000), 2026)).toEqual({ tax: Rs(60_000_000), percent: 10 });
    const r = computeReturn({ ...base, kind: "company", heads: heads({ businessProfit: Rs(320_000_000) }) });
    expect(r.totalTax).toBe(Rs(92_800_000 + 11_200_000));
  });

  it("taxes pension above Rs 1 crore at 5%, dividends and exports at their own rates", () => {
    const r = computeReturn({
      ...base,
      heads: heads({ pension: Rs(12_000_000), dividendStandard: Rs(1_000_000), dividendNoTaxCompany: Rs(100_000), dividendIpp: Rs(200_000), exportItPseb: Rs(10_000_000), exportServices: Rs(1_000_000) }),
    });
    expect(Object.fromEntries(r.separate.map((l) => [l.key, l.tax / 100]))).toEqual({
      pension: 100_000, dividend_15: 150_000, dividend_25: 25_000, dividend_ipp: 15_000, export_it: 25_000, export_services: 10_000,
    });
    expect(r.taxableIncome).toBe(0);
    expect(r.totalTax).toBe(Rs(325_000));
    expect(r.totalIncome).toBe(Rs(24_300_000));
    expect(computeReturn({ ...base, heads: heads({ pension: Rs(8_000_000) }) }).totalTax).toBe(0);
  });

  it.each([
    ["securities", "2024-08-01", "2025-10-01", 15],
    ["securities", "2023-01-10", "2025-06-01", 10],
    ["securities", "2023-07-01", "2024-07-01", 15], // exactly one year
    ["securities", "2023-07-01", "2024-07-02", 12.5],
    ["securities", "2020-01-01", "2025-09-01", 12.5],
    ["securities", "2012-01-01", "2025-09-01", 0],
    ["open_plot", "2020-01-01", "2025-12-01", 2.5],
    ["constructed", "2021-03-01", "2025-09-01", 0],
    ["constructed", "2023-03-01", "2025-09-01", 7.5],
    ["flat", "2023-06-01", "2025-01-01", 7.5],
    ["flat", "2022-06-01", "2025-01-01", 0],
    ["open_plot", "2024-08-01", "2026-03-01", 15],
  ] as const)("capital gain on %s bought %s, sold %s: %f%%", (asset, acquiredOn, disposedOn, percent) => {
    expect(capitalGainPercent({ asset, acquiredOn, disposedOn })).toBe(percent);
  });

  it("taxes capital gains on their own and sends a person off the Active Taxpayers' List to the CA", () => {
    const gain = { asset: "securities" as const, acquiredOn: "2024-08-01", disposedOn: "2025-10-01", gain: Rs(500_000) };
    const r = computeReturn({ ...base, heads: heads({ capitalGains: [gain] }) });
    expect(r.separate).toEqual([expect.objectContaining({ key: "capital_gain_securities", tax: Rs(75_000), rate: "15%" })]);
    expect(r.needsCa).toEqual([]);
    expect(computeReturn({ ...base, heads: heads({ capitalGains: [gain], onActiveTaxpayersList: false }) }).needsCa).toHaveLength(1);
    expect(computeReturn({ ...base, heads: heads({ capitalGains: [{ ...gain, disposedOn: "2024-01-01" }] }) }).needsCa[0]).toContain("before the purchase");
  });

  it("deducts Zakat, then gives credits for donations at the average rate within 30% of income", () => {
    const r = computeReturn({ ...base, heads: heads({ businessProfit: Rs(2_000_000), zakat: Rs(100_000), donations: Rs(500_000) }) });
    expect(r.taxableIncome).toBe(Rs(1_900_000));
    expect(r.slabTax).toBe(Rs(260_000));
    expect(r.taxCredits).toBe(Rs(68_421)); // 260,000 / 1,900,000 x 500,000
    expect(r.totalTax).toBe(Rs(191_579));
    const capped = computeReturn({ ...base, heads: heads({ businessProfit: Rs(2_000_000), donations: Rs(5_000_000) }) });
    expect(capped.taxCredits).toBe(Rs(87_000)); // 30% of 2,000,000 = 600,000 at 14.5%
  });

  it("gives credit for tax paid abroad, never more than Pakistan's tax on that income", () => {
    const r = computeReturn({ ...base, heads: heads({ foreignIncome: Rs(3_000_000), foreignTaxPaid: Rs(500_000) }) });
    expect(r.slabTax).toBe(Rs(590_000));
    expect(r.taxCredits).toBe(Rs(500_000));
    const high = computeReturn({ ...base, heads: heads({ foreignIncome: Rs(3_000_000), foreignTaxPaid: Rs(900_000) }) });
    expect(high.taxCredits).toBe(Rs(590_000));
    expect(high.totalTax).toBe(0);
  });

  it("parses stored heads, filling what is missing with nil", () => {
    expect(headsSchema.parse({ rentGross: 100 })).toEqual({ ...NO_HEADS, rentGross: 100 });
    expect(headsSchema.safeParse({ rentGross: -1 }).success).toBe(false);
    expect(headsSchema.safeParse({ minimumTaxPercent: 3 }).success).toBe(false);
  });
});
