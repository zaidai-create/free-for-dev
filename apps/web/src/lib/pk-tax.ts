/**
 * Pakistan income tax for a resident salaried individual, worked out with fixed, written rules.
 *
 * Scope on purpose: salary, bank profit and taxes already deducted. Anything else (business or
 * rental income, foreign income, capital gains, more than Rs 5 million of bank profit) is flagged
 * for the CA instead of guessed.
 *
 * Money is whole paisa; every tax amount is rounded down to a whole rupee, as returns are filed in
 * rupees.
 */

/** Rules for each supported tax year, with where they come from. */
export const RULES = {
  2026: {
    label: "Tax year 2026 (1 July 2025 to 30 June 2026)",
    source:
      "Income Tax Ordinance 2001, First Schedule, Part I, Division I (salaried) and Division IIIA, as amended by the Finance Act 2025; checked against the Riaz Ahmad, Saqib, Gohar & Co. Tax Card for Tax Year 2026 (July 2025).",
    // [from rupees, fixed tax at that point in rupees, rate in percent above it]
    slabs: [
      [0, 0, 0],
      [600_000, 0, 1],
      [1_200_000, 6_000, 11],
      [2_200_000, 116_000, 23],
      [3_200_000, 346_000, 30],
      [4_100_000, 616_000, 35],
    ] as const,
    surcharge: { overRupees: 10_000_000, percent: 9 },
    bankProfitPercent: 20,
    bankProfitLimitRupees: 5_000_000,
  },
} as const;

export type TaxYear = keyof typeof RULES;
export const TAX_YEARS = Object.keys(RULES).map(Number) as TaxYear[];

/** A tax already taken: the amount on the certificate and the amount FBR's record shows in IRIS. */
export type Credit = { section: string; label: string; perCertificate: number; perIris: number | null };

export type ReturnInput = {
  taxYear: TaxYear;
  /** Taxable salary for the year, as on the employer's salary certificate. */
  salary: number;
  /** Profit on bank deposits for the year. */
  bankProfit: number;
  /** Any other income. Not worked out here: it sends the return to the CA. */
  otherIncome: number;
  credits: Credit[];
};

export type Mismatch = { section: string; label: string; perCertificate: number; perIris: number; difference: number };

export type ReturnResult = {
  taxableIncome: number;
  slabTax: number;
  surcharge: number;
  bankProfitTax: number;
  totalTax: number;
  creditsClaimed: number;
  /** Positive: to pay. Negative: refund due. */
  balance: number;
  mismatches: Mismatch[];
  unconfirmed: Credit[];
  needsCa: string[];
  steps: { label: string; amount: number; note?: string }[];
};

const RUPEE = 100;
const wholeRupees = (paisa: number) => Math.floor(paisa / RUPEE) * RUPEE;
const pct = (paisa: number, percent: number) => wholeRupees((paisa * percent) / 100);

/** Tax on taxable salary income using the year's slabs. */
export function slabTax(taxableIncome: number, year: TaxYear): number {
  const slabs = RULES[year].slabs;
  let tax = 0;
  for (const [from, fixed, rate] of slabs) {
    const fromPaisa = from * RUPEE;
    if (taxableIncome > fromPaisa) tax = fixed * RUPEE + pct(taxableIncome - fromPaisa, rate);
  }
  return tax;
}

export function computeReturn(input: ReturnInput): ReturnResult {
  const rules = RULES[input.taxYear];
  if (!rules) throw new RangeError(`tax year ${input.taxYear} is not supported`);
  for (const n of [input.salary, input.bankProfit, input.otherIncome, ...input.credits.flatMap((c) => [c.perCertificate, c.perIris ?? 0])]) {
    if (!Number.isSafeInteger(n) || n < 0) throw new RangeError("amounts must be whole, non-negative paisa");
  }

  const needsCa: string[] = [];
  if (input.otherIncome > 0) needsCa.push("There is income other than salary and bank profit. A CA must prepare this return.");
  if (input.bankProfit > rules.bankProfitLimitRupees * RUPEE) {
    needsCa.push(`Bank profit is more than Rs ${rules.bankProfitLimitRupees.toLocaleString("en-PK")}; it is then taxed with other income. A CA must check it.`);
  }

  const taxableIncome = input.salary;
  const base = slabTax(taxableIncome, input.taxYear);
  const surcharge = taxableIncome > rules.surcharge.overRupees * RUPEE ? pct(base, rules.surcharge.percent) : 0;
  const bankProfitTax = pct(input.bankProfit, rules.bankProfitPercent);
  const totalTax = base + surcharge + bankProfitTax;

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

  const steps: ReturnResult["steps"] = [
    { label: "Taxable salary", amount: taxableIncome },
    { label: "Tax on salary (slabs)", amount: base, note: rules.label },
  ];
  if (surcharge) steps.push({ label: `Surcharge (${rules.surcharge.percent}% of tax, income above Rs 1 crore)`, amount: surcharge });
  if (input.bankProfit) steps.push({ label: `Tax on bank profit (${rules.bankProfitPercent}%, section 7B)`, amount: bankProfitTax });
  steps.push({ label: "Total tax for the year", amount: totalTax });
  steps.push({ label: "Less: tax already deducted", amount: -creditsClaimed });
  steps.push({ label: totalTax - creditsClaimed >= 0 ? "Tax to pay" : "Refund due", amount: Math.abs(totalTax - creditsClaimed) });

  return { taxableIncome, slabTax: base, surcharge, bankProfitTax, totalTax, creditsClaimed, balance: totalTax - creditsClaimed, mismatches, unconfirmed, needsCa, steps };
}

/** The common withholding sections a salaried person's return claims. */
export const CREDIT_SECTIONS = [
  { section: "149", label: "Salary (employer)" },
  { section: "151", label: "Bank profit" },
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
