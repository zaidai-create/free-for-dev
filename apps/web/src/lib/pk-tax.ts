/**
 * Pakistan income tax for resident individuals, firms (AOPs) and companies, worked out with fixed,
 * written rules: salary, business, rent, pension, other sources, foreign income, profit on debt,
 * dividends, capital gains on shares and property, exported services, Zakat, donations, pension
 * fund, minimum tax on turnover and super tax.
 *
 * What the rules do not cover (a person not on the Active Taxpayers' List selling assets, more
 * than Rs 5 million of profit on debt, income with no rule) is flagged for the CA instead of
 * guessed, and every figure is still reviewed by a person before it is filed.
 *
 * Money is whole paisa; every tax amount is rounded down to a whole rupee, as returns are filed in
 * rupees.
 */

import { z } from "zod";

/** Rules for each supported tax year, with where they come from. */
export const RULES = {
  2026: {
    label: "Tax year 2026 (1 July 2025 to 30 June 2026)",
    source:
      "Income Tax Ordinance 2001, First Schedule, Part I, as amended by the Finance Act 2025; checked against KPMG Taseer Hadi & Co., A Brief on Finance Act 2025, Tax Rate Card (July 2025), and the Riaz Ahmad, Saqib, Gohar & Co. Tax Card for Tax Year 2026.",
    // [from rupees, fixed tax at that point in rupees, rate in percent above it]
    // Division I, clause 1: an individual whose salary is more than 75% of taxable income.
    slabs: [
      [0, 0, 0],
      [600_000, 0, 1],
      [1_200_000, 6_000, 11],
      [2_200_000, 116_000, 23],
      [3_200_000, 346_000, 30],
      [4_100_000, 616_000, 35],
    ] as const,
    // Division I: every other individual, and associations of persons.
    businessSlabs: [
      [0, 0, 0],
      [600_000, 0, 15],
      [1_200_000, 90_000, 20],
      [1_600_000, 170_000, 30],
      [3_200_000, 650_000, 40],
      [5_600_000, 1_610_000, 45],
    ] as const,
    // A professional firm that may not incorporate pays 40%, not 45%, on the top band.
    professionalFirmTopPercent: 40,
    salaryShareForSalariedSlabs: 75,
    // Section 4AB: 10% of Division I tax above Rs 1 crore; 9% for an individual with salary income.
    surcharge: { overRupees: 10_000_000, percent: 9, businessPercent: 10 },
    // Division I, clause 2: pension from a former employer.
    pension: { freeUpToRupees: 10_000_000, percentAbove: 5 },
    // Division II.
    companyPercent: { small: 20, banking: 39, other: 29 },
    // Division IIB, section 4C, tax year 2026 onwards: [over rupees, percent of the whole income].
    superTax: [
      [150_000_000, 1],
      [200_000_000, 1.5],
      [250_000_000, 2.5],
      [300_000_000, 3.5],
      [350_000_000, 5.5],
      [400_000_000, 7.5],
      [500_000_000, 10],
    ] as const,
    // Division III: dividends.
    dividendPercent: { standard: 15, noTaxCompany: 25, ipp: 7.5 },
    // Division IIIA, section 7B: profit on debt.
    bankProfitPercent: 20,
    otherProfitOnDebtPercent: 15,
    bankProfitLimitRupees: 5_000_000,
    // Division IX, section 113: share of turnover; individuals and AOPs only from Rs 10 crore turnover.
    minimumTax: { percents: [1.25, 0.75, 0.5, 0.25] as const, individualTurnoverFromRupees: 100_000_000, carryForwardYears: 2 },
    // Section 154A, rate card: IT and IT-enabled exports by PSEB-registered persons, and other exported services.
    exportPercent: { itPseb: 0.25, services: 1 },
    // Sections 61 and 63: the most of taxable income that can earn a credit.
    donationCapPercent: { person: 30, company: 20 },
    pensionFundCapPercent: 20,
  },
} as const;

export type TaxYear = keyof typeof RULES;
export const TAX_YEARS = Object.keys(RULES).map(Number) as TaxYear[];

export const TAXPAYER_KINDS = [
  { key: "individual", label: "Individual" },
  { key: "aop", label: "Firm or AOP" },
  { key: "company", label: "Company" },
] as const;
export type TaxpayerKind = (typeof TAXPAYER_KINDS)[number]["key"];

const paisa = z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const capitalGainSchema = z.object({
  asset: z.enum(["securities", "open_plot", "constructed", "flat"]),
  acquiredOn: isoDate,
  disposedOn: isoDate,
  gain: paisa,
});
export type CapitalGain = z.infer<typeof capitalGainSchema>;

/**
 * Every income head and allowance beyond salary and bank profit. Stored as one JSON object on the
 * return; anything missing is nil. Amounts are paisa.
 */
export const headsSchema = z.object({
  businessProfit: paisa.default(0),
  turnover: paisa.default(0),
  minimumTaxPercent: z.union([z.literal(1.25), z.literal(0.75), z.literal(0.5), z.literal(0.25)]).default(1.25),
  rentGross: paisa.default(0),
  rentExpenses: paisa.default(0),
  pension: paisa.default(0),
  otherSources: paisa.default(0),
  foreignIncome: paisa.default(0),
  foreignTaxPaid: paisa.default(0),
  dividendStandard: paisa.default(0),
  dividendNoTaxCompany: paisa.default(0),
  dividendIpp: paisa.default(0),
  otherProfitOnDebt: paisa.default(0),
  capitalGains: z.array(capitalGainSchema).max(20).default([]),
  exportItPseb: paisa.default(0),
  exportServices: paisa.default(0),
  zakat: paisa.default(0),
  donations: paisa.default(0),
  pensionFund: paisa.default(0),
  companyKind: z.enum(["small", "banking", "other"]).default("other"),
  professionalFirm: z.boolean().default(false),
  onActiveTaxpayersList: z.boolean().default(true),
});
export type IncomeHeads = z.infer<typeof headsSchema>;
export const NO_HEADS: IncomeHeads = headsSchema.parse({});

/** A tax already taken: the amount on the certificate and the amount FBR's record shows in IRIS. */
export type Credit = { section: string; label: string; perCertificate: number; perIris: number | null };

export type ReturnInput = {
  taxYear: TaxYear;
  /** Who is filing. Individuals by default. */
  kind?: TaxpayerKind;
  /** Taxable salary for the year, as on the employer's salary certificate. */
  salary: number;
  /** Profit on bank deposits for the year. */
  bankProfit: number;
  /** Income Financey has no rule for. It sends the return to the CA. */
  otherIncome: number;
  heads?: IncomeHeads;
  credits: Credit[];
};

export type Mismatch = { section: string; label: string; perCertificate: number; perIris: number; difference: number };

/** One line of tax the return carries, in the order IRIS shows it. */
export type TaxLine = { key: string; label: string; income: number; tax: number; rate: string };

export type ReturnResult = {
  kind: TaxpayerKind;
  /** Income taxed at the normal rates, after Zakat. */
  taxableIncome: number;
  /** Every income before tax, for the wealth statement. */
  totalIncome: number;
  slabTax: number;
  surcharge: number;
  bankProfitTax: number;
  /** Normal tax after credits, before the minimum-tax test. */
  normalTax: number;
  minimumTax: number;
  superTax: number;
  taxCredits: number;
  separate: TaxLine[];
  totalTax: number;
  creditsClaimed: number;
  /** Positive: to pay. Negative: refund due. */
  balance: number;
  mismatches: Mismatch[];
  unconfirmed: Credit[];
  /** Things Financey cannot work out. The return is prepared by hand. */
  needsCa: string[];
  /** Things worked out, which the reviewer must still look at. */
  checks: string[];
  steps: { label: string; amount: number; note?: string }[];
};

const RUPEE = 100;
const wholeRupees = (paisa: number) => Math.floor(paisa / RUPEE) * RUPEE;
const pct = (paisa: number, percent: number) => wholeRupees((paisa * percent) / 100);
const rs = (rupees: number) => `Rs ${rupees.toLocaleString("en-PK")}`;

type Slabs = readonly (readonly [number, number, number])[];

function onSlabs(taxableIncome: number, slabs: Slabs): number {
  let tax = 0;
  for (const [from, fixed, rate] of slabs) {
    const fromPaisa = from * RUPEE;
    if (taxableIncome > fromPaisa) tax = fixed * RUPEE + pct(taxableIncome - fromPaisa, rate);
  }
  return tax;
}

/** Tax on taxable salary income using the year's salaried slabs. */
export function slabTax(taxableIncome: number, year: TaxYear): number {
  return onSlabs(taxableIncome, RULES[year].slabs);
}

/** Tax for an individual who is not salaried, or an association of persons. */
export function businessSlabTax(taxableIncome: number, year: TaxYear, professionalFirm = false): number {
  const slabs = RULES[year].businessSlabs;
  if (!professionalFirm) return onSlabs(taxableIncome, slabs);
  const top = RULES[year].professionalFirmTopPercent;
  return onSlabs(taxableIncome, slabs.map(([from, fixed, rate], i) => [from, fixed, i === slabs.length - 1 ? top : rate] as const));
}

/** Super tax (section 4C): a share of the whole income once it passes Rs 15 crore. */
export function superTax(income: number, year: TaxYear): { tax: number; percent: number } {
  let percent = 0;
  for (const [over, rate] of RULES[year].superTax) if (income > over * RUPEE) percent = rate;
  return { tax: pct(income, percent), percent };
}

/** The same calendar date n years later, as YYYY-MM-DD (29 February stays a string, which still compares correctly). */
function yearsAfter(date: string, n: number): string {
  return `${String(Number(date.slice(0, 4)) + n).padStart(4, "0")}${date.slice(4)}`;
}
/**
 * Index of the holding-period band: 0 = does not exceed one year, 1 = exceeds one year but not
 * two, and so on. Exactly one year to the day still "does not exceed one year".
 */
function band(acquiredOn: string, disposedOn: string): number {
  let n = 0;
  while (disposedOn > yearsAfter(acquiredOn, n + 1)) n += 1;
  return n;
}

/**
 * The rate on a capital gain for a person on the Active Taxpayers' List (Divisions VII and VIII).
 * Null when the dates do not make sense.
 */
export function capitalGainPercent(gain: Pick<CapitalGain, "asset" | "acquiredOn" | "disposedOn">): number | null {
  const { asset, acquiredOn, disposedOn } = gain;
  if (Number.isNaN(Date.parse(acquiredOn)) || Number.isNaN(Date.parse(disposedOn)) || disposedOn < acquiredOn || disposedOn > "2100-01-01") return null;
  const b = band(acquiredOn, disposedOn);
  if (asset === "securities") {
    if (acquiredOn >= "2024-07-01") return 15;
    if (acquiredOn >= "2022-07-01") return [15, 12.5, 10, 7.5, 5, 2.5][b] ?? 0;
    if (acquiredOn >= "2013-07-01") return 12.5;
    return 0;
  }
  if (acquiredOn >= "2024-07-01") return 15;
  const table = { open_plot: [15, 12.5, 10, 7.5, 5, 2.5], constructed: [15, 10, 7.5, 5], flat: [15, 7.5] }[asset];
  return table[b] ?? 0;
}

/** 2025-10-01 as 01/10/2025, the way dates are shown everywhere in Financey. */
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

const ASSET_LABEL: Record<CapitalGain["asset"], string> = {
  securities: "Shares and securities",
  open_plot: "Open plot",
  constructed: "House or building",
  flat: "Flat",
};

function averageRate(tax: number, income: number) {
  return income > 0 ? tax / income : 0;
}

export function computeReturn(input: ReturnInput): ReturnResult {
  const rules = RULES[input.taxYear];
  if (!rules) throw new RangeError(`tax year ${input.taxYear} is not supported`);
  const kind = input.kind ?? "individual";
  const h = input.heads ?? NO_HEADS;
  const amounts = [
    input.salary, input.bankProfit, input.otherIncome,
    ...input.credits.flatMap((c) => [c.perCertificate, c.perIris ?? 0]),
    ...Object.entries(h).flatMap(([k, v]) => (typeof v === "number" && k !== "minimumTaxPercent" ? [v] : [])),
    ...h.capitalGains.map((g) => g.gain),
  ];
  for (const n of amounts) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("amounts must be whole, non-negative paisa");
  }

  const needsCa: string[] = [];
  const checks: string[] = [];
  const steps: ReturnResult["steps"] = [];
  const isCompany = kind === "company";

  if (input.otherIncome > 0) needsCa.push("There is income Financey has no rule for. A CA must prepare this return.");
  if (isCompany && input.salary > 0) needsCa.push("A company does not earn a salary. Move this amount to business income.");
  if (kind === "aop" && input.salary > 0) needsCa.push("A firm or AOP does not earn a salary. Its partners file their own returns.");
  if (!isCompany && input.bankProfit + h.otherProfitOnDebt > rules.bankProfitLimitRupees * RUPEE) {
    needsCa.push(`Profit on debt is more than ${rs(rules.bankProfitLimitRupees)}; it is then taxed with other income. A CA must check it.`);
  }
  if (!h.onActiveTaxpayersList && h.capitalGains.length > 0) {
    needsCa.push("The taxpayer was not on the Active Taxpayers' List, so capital gains are taxed at the normal rates, not less than 15%. A CA must work this out.");
  }
  if (h.pension > rules.pension.freeUpToRupees * RUPEE) {
    checks.push("Pension is above Rs 1 crore: check whether the surcharge applies to the tax on it.");
  }

  // Normal income, taxed at the slab or company rate.
  const rentNet = Math.max(0, h.rentGross - h.rentExpenses);
  // A company's profit on debt is business income at the company rate; others pay section 7B.
  const debtInNormal = isCompany ? input.bankProfit + h.otherProfitOnDebt : 0;
  const grossNormal = input.salary + h.businessProfit + rentNet + h.otherSources + h.foreignIncome + debtInNormal;
  const zakat = Math.min(h.zakat, grossNormal);
  const taxableIncome = grossNormal - zakat;

  if (input.salary) steps.push({ label: "Salary", amount: input.salary });
  if (h.businessProfit) steps.push({ label: "Business profit", amount: h.businessProfit });
  if (rentNet) steps.push({ label: "Rent, less allowed expenses (section 15A)", amount: rentNet });
  if (h.otherSources) steps.push({ label: "Other sources", amount: h.otherSources });
  if (h.foreignIncome) steps.push({ label: "Foreign income", amount: h.foreignIncome });
  if (debtInNormal) steps.push({ label: "Profit on debt (company income)", amount: debtInNormal });
  if (zakat) steps.push({ label: "Less: Zakat paid (section 60)", amount: -zakat });
  steps.push({ label: "Taxable income", amount: taxableIncome });

  let base: number;
  let surcharge = 0;
  if (isCompany) {
    const percent = rules.companyPercent[h.companyKind];
    base = pct(taxableIncome, percent);
    steps.push({ label: `Tax at ${percent}% (${h.companyKind === "small" ? "small company" : h.companyKind === "banking" ? "banking company" : "company"})`, amount: base, note: rules.label });
    checks.push("Alternative corporate tax (section 113C) is not worked out here. Compare it with the tax below.");
  } else {
    const salaried = kind === "individual" && input.salary * 100 > taxableIncome * rules.salaryShareForSalariedSlabs;
    base = salaried ? slabTax(taxableIncome, input.taxYear) : businessSlabTax(taxableIncome, input.taxYear, kind === "aop" && h.professionalFirm);
    steps.push({ label: salaried ? "Tax on income (salaried slabs)" : "Tax on income (business slabs)", amount: base, note: rules.label });
    if (taxableIncome > rules.surcharge.overRupees * RUPEE) {
      const percent = kind === "individual" && input.salary > 0 ? rules.surcharge.percent : rules.surcharge.businessPercent;
      surcharge = pct(base, percent);
      steps.push({ label: `Surcharge (${percent}% of tax, income above Rs 1 crore)`, amount: surcharge });
      if (kind === "individual" && input.salary > 0 && !salaried) {
        checks.push("The surcharge is taken at 9% because there is salary income, but most income is not salary. Confirm the rate.");
      }
    }
  }

  // Credits at the average rate: donations (61), pension fund (63), and tax paid abroad (103).
  const assessed = base + surcharge;
  const avg = averageRate(assessed, taxableIncome);
  const donationCap = pct(taxableIncome, isCompany ? rules.donationCapPercent.company : rules.donationCapPercent.person);
  const donationCredit = wholeRupees(Math.min(h.donations, donationCap) * avg);
  const pensionFundCredit = kind === "individual" ? wholeRupees(Math.min(h.pensionFund, pct(taxableIncome, rules.pensionFundCapPercent)) * avg) : 0;
  const foreignCredit = wholeRupees(Math.min(h.foreignTaxPaid, h.foreignIncome * avg));
  if (h.pensionFund && kind !== "individual") checks.push("Only an individual can claim the pension fund credit (section 63). It is left out.");
  const taxCredits = Math.min(assessed, donationCredit + pensionFundCredit + foreignCredit);
  if (donationCredit) steps.push({ label: "Less: credit for donations (section 61)", amount: -donationCredit });
  if (pensionFundCredit) steps.push({ label: "Less: credit for pension fund (section 63)", amount: -pensionFundCredit });
  if (foreignCredit) steps.push({ label: "Less: credit for tax paid abroad (section 103)", amount: -foreignCredit });
  const normalTax = assessed - taxCredits;

  // Minimum tax on turnover (section 113): companies always, individuals and AOPs from Rs 10 crore.
  const minimumApplies = h.turnover > 0 && (isCompany || h.turnover >= rules.minimumTax.individualTurnoverFromRupees * RUPEE);
  const minimumTax = minimumApplies ? pct(h.turnover, h.minimumTaxPercent) : 0;
  let normalPayable = normalTax;
  if (minimumTax > normalTax) {
    normalPayable = minimumTax;
    steps.push({ label: `Minimum tax: ${h.minimumTaxPercent}% of turnover (section 113)`, amount: minimumTax, note: "It is more than the normal tax, so it is paid instead." });
    checks.push(`Minimum tax is more than the normal tax by ${rs((minimumTax - normalTax) / RUPEE)}. The difference can be carried forward for ${rules.minimumTax.carryForwardYears} years.`);
    if (!isCompany && (input.salary > 0 || rentNet > 0)) checks.push("Minimum tax is compared with the tax on all normal income, not only the business. Check it.");
  }

  // Taxed on their own, at fixed rates.
  const separate: TaxLine[] = [];
  const add = (key: string, label: string, income: number, percent: number) => {
    if (income > 0) separate.push({ key, label, income, tax: pct(income, percent), rate: `${percent}%` });
  };
  if (!isCompany) {
    add("bank_profit", "Profit on bank deposits (section 7B)", input.bankProfit, rules.bankProfitPercent);
    add("profit_on_debt", "Other profit on debt (section 7B)", h.otherProfitOnDebt, rules.otherProfitOnDebtPercent);
  }
  if (h.pension > 0) {
    const above = Math.max(0, h.pension - rules.pension.freeUpToRupees * RUPEE);
    separate.push({ key: "pension", label: "Pension from former employer", income: h.pension, tax: pct(above, rules.pension.percentAbove), rate: `${rules.pension.percentAbove}% above ${rs(rules.pension.freeUpToRupees)}` });
  }
  add("dividend_15", "Dividends", h.dividendStandard, rules.dividendPercent.standard);
  add("dividend_25", "Dividends from a company that paid no tax, or debt funds", h.dividendNoTaxCompany, rules.dividendPercent.noTaxCompany);
  add("dividend_ipp", "Dividends from power producers (IPPs)", h.dividendIpp, rules.dividendPercent.ipp);
  add("export_it", "IT exports, PSEB registered (section 154A)", h.exportItPseb, rules.exportPercent.itPseb);
  add("export_services", "Services exported (section 154A)", h.exportServices, rules.exportPercent.services);
  for (const [i, g] of h.capitalGains.entries()) {
    const percent = capitalGainPercent(g);
    if (percent === null) {
      needsCa.push(`Capital gain ${i + 1}: the sale date is before the purchase date.`);
      continue;
    }
    if (g.gain > 0) {
      separate.push({ key: g.asset === "securities" ? "capital_gain_securities" : "capital_gain_property", label: `${ASSET_LABEL[g.asset]}, bought ${dmy(g.acquiredOn)}, sold ${dmy(g.disposedOn)}`, income: g.gain, tax: pct(g.gain, percent), rate: `${percent}%` });
    }
  }
  if (isCompany && h.dividendNoTaxCompany > 0) checks.push("A company's dividend from debt funds may be taxed at 29%. Check the fund's statement.");
  for (const line of separate) steps.push({ label: `Tax on ${line.label.charAt(0).toLowerCase()}${line.label.slice(1)} (${line.rate})`, amount: line.tax });

  // Super tax (section 4C) on the whole income once it passes Rs 15 crore.
  const separateIncome = separate.reduce((s, l) => s + l.income, 0);
  const totalIncome = grossNormal + separateIncome;
  const sup = superTax(totalIncome - zakat, input.taxYear);
  if (sup.tax) {
    steps.push({ label: `Super tax (${sup.percent}% of income, section 4C)`, amount: sup.tax });
    checks.push("Super tax is worked out on all income. Confirm the income under section 4C (one home's capital gain is left out of it).");
  }

  const bankProfitTax = separate.find((l) => l.key === "bank_profit")?.tax ?? 0;
  const totalTax = normalPayable + separate.reduce((s, l) => s + l.tax, 0) + sup.tax;

  // Claim what FBR's own record shows. Where the certificate and IRIS disagree, claim the lower
  // amount and show the difference: claiming more than FBR holds leads to a notice.
  const mismatches: Mismatch[] = [];
  const unconfirmed: Credit[] = [];
  let creditsClaimed = 0;
  for (const c of input.credits) {
    if (c.perIris === null) {
      unconfirmed.push(c);
      creditsClaimed += c.perCertificate;
      continue;
    }
    if (c.perIris !== c.perCertificate) {
      mismatches.push({ section: c.section, label: c.label, perCertificate: c.perCertificate, perIris: c.perIris, difference: c.perCertificate - c.perIris });
    }
    creditsClaimed += Math.min(c.perCertificate, c.perIris);
  }

  steps.push({ label: "Total tax for the year", amount: totalTax });
  steps.push({ label: "Less: tax already deducted", amount: -creditsClaimed });
  steps.push({ label: totalTax - creditsClaimed >= 0 ? "Tax to pay" : "Refund due", amount: Math.abs(totalTax - creditsClaimed) });

  return {
    kind, taxableIncome, totalIncome, slabTax: base, surcharge, bankProfitTax, normalTax, minimumTax, superTax: sup.tax, taxCredits,
    separate, totalTax, creditsClaimed, balance: totalTax - creditsClaimed, mismatches, unconfirmed, needsCa, checks, steps,
  };
}

/** One income figure as IRIS asks for it, with the names IRIS uses for the field. */
export type IncomeLine = { key: string; label: string; amount: number; irisLabels: string[] };

/**
 * Every income figure on the return, in the order the IRIS return form lists them. Used for the
 * read-only summary, the "values to type in IRIS" list and the IRIS fill plan, so they agree.
 */
export function incomeLines(input: { salary: number; bankProfit: number; heads: IncomeHeads }): IncomeLine[] {
  const h = input.heads;
  const lines: IncomeLine[] = [
    { key: "salary", label: "Salary", amount: input.salary, irisLabels: ["Pay, Wages or Other Remuneration", "Salary", "Income from Salary"] },
    { key: "pension", label: "Pension from former employer", amount: h.pension, irisLabels: ["Pension", "Pension received from former employer"] },
    { key: "business", label: "Business profit", amount: h.businessProfit, irisLabels: ["Income from Business", "Business Income", "Profit / (Loss)"] },
    { key: "turnover", label: "Turnover (for minimum tax)", amount: h.turnover, irisLabels: ["Turnover", "Gross Receipts", "Net Sales"] },
    { key: "rent", label: "Rent received", amount: h.rentGross, irisLabels: ["Income from Property", "Rent Received or Receivable"] },
    { key: "rent_expenses", label: "Expenses on the property (section 15A)", amount: h.rentExpenses, irisLabels: ["Deductions from rent", "Repair, Insurance, Taxes on property"] },
    { key: "other_sources", label: "Other sources", amount: h.otherSources, irisLabels: ["Income from Other Sources", "Other Sources"] },
    { key: "foreign", label: "Foreign income", amount: h.foreignIncome, irisLabels: ["Foreign Income", "Foreign Source Income"] },
    { key: "bank_profit", label: "Profit on bank deposits", amount: input.bankProfit, irisLabels: ["Profit on Debt", "Profit on Bank Deposits", "Profit on debt u/s 7B"] },
    { key: "profit_on_debt", label: "Other profit on debt", amount: h.otherProfitOnDebt, irisLabels: ["Profit on Debt u/s 7B", "Profit on National Savings"] },
    { key: "dividend_15", label: "Dividends", amount: h.dividendStandard, irisLabels: ["Dividend u/s 150", "Dividend"] },
    { key: "dividend_25", label: "Dividends from a company that paid no tax, or debt funds", amount: h.dividendNoTaxCompany, irisLabels: ["Dividend u/s 150 @ 25%", "Dividend from Mutual Funds"] },
    { key: "dividend_ipp", label: "Dividends from power producers (IPPs)", amount: h.dividendIpp, irisLabels: ["Dividend from IPPs", "Dividend u/s 150 @ 7.5%"] },
    ...h.capitalGains.map((g, i) => ({
      key: g.asset === "securities" ? `capital_gain_securities_${i + 1}` : `capital_gain_property_${i + 1}`,
      label: `Capital gain: ${ASSET_LABEL[g.asset].toLowerCase()} (bought ${dmy(g.acquiredOn)}, sold ${dmy(g.disposedOn)})`,
      amount: g.gain,
      irisLabels: g.asset === "securities" ? ["Capital Gain on Securities u/s 37A", "Capital Gains"] : ["Capital Gain on Immovable Property u/s 37(1A)", "Capital Gains"],
    })),
    { key: "export_it", label: "IT exports, PSEB registered", amount: h.exportItPseb, irisLabels: ["Export of Computer Software or IT Services u/s 154A", "Export of Services"] },
    { key: "export_services", label: "Services exported", amount: h.exportServices, irisLabels: ["Export of Services u/s 154A", "Export of Services"] },
    { key: "zakat", label: "Zakat paid (section 60)", amount: h.zakat, irisLabels: ["Zakat", "Deductible Allowances: Zakat"] },
    { key: "donations", label: "Donations (section 61)", amount: h.donations, irisLabels: ["Charitable Donations", "Tax Credits: Donations"] },
    { key: "pension_fund", label: "Pension fund contribution (section 63)", amount: h.pensionFund, irisLabels: ["Contribution to Approved Pension Fund", "Tax Credits: Pension Fund"] },
    { key: "foreign_tax", label: "Tax paid abroad (section 103)", amount: h.foreignTaxPaid, irisLabels: ["Foreign Tax Credit", "Tax paid abroad"] },
  ];
  return lines.filter((l) => l.amount > 0);
}

/** The IRIS return form for each kind of taxpayer. */
export const IRIS_FORM: Record<TaxpayerKind, string> = {
  individual: "114(1) Return of Income (individual), with 116(2) Wealth Statement",
  aop: "114(1) Return of Income (association of persons)",
  company: "114(1) Return of Income (company)",
};

/** The withholding and advance tax sections a return commonly claims. */
export const CREDIT_SECTIONS = [
  { section: "149", label: "Salary (employer)" },
  { section: "151", label: "Bank profit" },
  { section: "150", label: "Dividends" },
  { section: "155", label: "Rent" },
  { section: "153", label: "Payments for goods, services or contracts" },
  { section: "154A", label: "Export of services" },
  { section: "148", label: "Imports" },
  { section: "147", label: "Advance tax paid" },
  { section: "37A", label: "Capital gain on shares (NCCPL)" },
  { section: "231B", label: "Motor vehicle registration or transfer" },
  { section: "235", label: "Electricity bill" },
  { section: "236", label: "Mobile phone and internet" },
  { section: "236C", label: "Sale or transfer of property" },
  { section: "236K", label: "Purchase of property" },
] as const;

/** CNIC 12345-1234567-1 kept as 12345-•••••••-1: enough to recognise, not enough to misuse. */
export function maskCnic(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  if (digits.length !== 13) return null;
  return `${digits.slice(0, 5)}-•••••••-${digits.slice(12)}`;
}

export type WealthCheck = { expectedClosing: number; difference: number };

/**
 * The wealth statement must explain how net assets changed: what was there at the start, plus
 * income after tax, less what was spent, should equal what is there at the end. IRIS calls any gap
 * the "unreconciled amount" and it must be nil before the statement can be submitted.
 * Positive difference: assets grew more than the income explains. Negative: expenses look too low.
 */
export function wealthCheck(input: { opening: number; closing: number; income: number; tax: number; expenses: number }): WealthCheck {
  const expectedClosing = input.opening + input.income - input.tax - input.expenses;
  return { expectedClosing, difference: input.closing - expectedClosing };
}

/** A short message for the taxpayer in Roman Urdu, to send on WhatsApp. No CNIC, no figures beyond the totals. */
export function taxpayerMessage(input: { name: string; taxYear: number; totalTax: string; deducted: string; balance: number; balanceText: string }): string {
  const last =
    input.balance > 0 ? `Mazeed jama karwana hai: ${input.balanceText}.`
    : input.balance < 0 ? `Aap ko refund banta hai: ${input.balanceText}.`
    : "Na kuch jama karwana hai, na refund.";
  return [
    `Assalam o Alaikum ${input.name},`,
    `Aap ka tax year ${input.taxYear} ka income tax return tayyar hai.`,
    `Kul tax: ${input.totalTax}. Pehle se kata hua: ${input.deducted}.`,
    last,
    "Agar sab theek hai to \"OK\" likh kar bhej dein, phir hum IRIS par file kar denge.",
  ].join("\n");
}
