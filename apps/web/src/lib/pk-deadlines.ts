// Standard Pakistan due dates, worked out per client for the months ahead.
//
// Only dates with a source are here. The sales tax and annual return dates are from FBR's own
// due-date pages (read 05/12/2026). Advance tax dates are from s.147 as summarised by several
// firms; they agree, but no FBR page was found that lists them, so the calendar says "check".
// Withholding statements (s.165) are left out on purpose: published calendars disagree on the
// day, so the firm adds them itself once a CA has confirmed it.
//
// Dates are not moved for weekends or holidays: FBR announces any change, and the calendar shows
// the weekday so it is seen.

export type DeadlineRuleCode =
  | "st_annex_c"
  | "st_payment"
  | "st_return"
  | "advance_tax"
  | "it_return_company"
  | "it_return_individual";

export type DeadlineRule = {
  code: DeadlineRuleCode;
  label: string;
  when: string;
  group: "sales_tax" | "income_tax";
  source: string;
  /** False when the date is not on an FBR page: the reviewer confirms it. */
  fromFbr: boolean;
};

const FBR_SALES_TAX = "FBR, Sales Tax Due Dates (fbr.gov.pk)";
const FBR_INCOME_TAX = "FBR, Income Tax Due Dates (fbr.gov.pk)";

export const DEADLINE_RULES: DeadlineRule[] = [
  { code: "st_annex_c", label: "Sales tax Annex-C", when: "10th of the next month", group: "sales_tax", source: FBR_SALES_TAX, fromFbr: true },
  { code: "st_payment", label: "Sales tax payment", when: "15th of the next month", group: "sales_tax", source: FBR_SALES_TAX, fromFbr: true },
  { code: "st_return", label: "Sales tax return", when: "18th of the next month", group: "sales_tax", source: FBR_SALES_TAX, fromFbr: true },
  {
    code: "advance_tax",
    label: "Advance tax instalment (s.147)",
    when: "25 September, 25 December, 25 March, 15 June",
    group: "income_tax",
    source: "s.147 Income Tax Ordinance 2001, as summarised by tax firms; check with your CA",
    fromFbr: false,
  },
  { code: "it_return_company", label: "Income tax return, company", when: "31 December", group: "income_tax", source: FBR_INCOME_TAX, fromFbr: true },
  {
    code: "it_return_individual",
    label: "Income tax return, individual or AOP",
    when: "30 September",
    group: "income_tax",
    source: FBR_INCOME_TAX,
    fromFbr: true,
  },
];

export type StandardDeadline = { rule_code: DeadlineRuleCode; title: string; due_date: string; source: string };

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const pad = (n: number) => String(n).padStart(2, "0");
const iso = (y: number, m: number, d: number) => `${y}-${pad(m)}-${pad(d)}`;

/** A YYYY-MM-DD date a whole number of months later, kept within the month (31 Jan + 1 = 28 Feb). */
export function addMonths(day: string, months: number): string {
  const [y, m, d] = day.split("-").map(Number) as [number, number, number];
  const index = y * 12 + (m - 1) + months;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return iso(year, month, Math.min(d, last));
}

/** The Pakistan tax year a date falls in: 1 July 2026 to 30 June 2027 is tax year 2027. */
export function taxYearOf(day: string): number {
  const [y, m] = day.split("-").map(Number) as [number, number];
  return m >= 7 ? y + 1 : y;
}

/**
 * Every standard deadline for the chosen rules that falls from `from` up to `months` months
 * later, both days included, in date order.
 */
export function standardDeadlines(from: string, months: number, codes: DeadlineRuleCode[]): StandardDeadline[] {
  const to = addMonths(from, months);
  const wanted = new Set(codes);
  const out: StandardDeadline[] = [];
  const push = (code: DeadlineRuleCode, title: string, due: string) => {
    const rule = DEADLINE_RULES.find((r) => r.code === code);
    if (rule && wanted.has(code) && due >= from && due <= to) out.push({ rule_code: code, title, due_date: due, source: rule.source });
  };

  const [fy, fm] = from.split("-").map(Number) as [number, number];
  // Monthly sales tax: the period is the month before the due date. Start a month early so the
  // previous month's return, due this month, is included.
  for (let i = -1; i <= months; i++) {
    const period = addMonths(iso(fy, fm, 1), i);
    const [py, pm] = period.split("-").map(Number) as [number, number];
    const next = addMonths(period, 1);
    const [ny, nm] = next.split("-").map(Number) as [number, number];
    const name = `${MONTHS[pm - 1]} ${py}`;
    push("st_annex_c", `Sales tax Annex-C for ${name}`, iso(ny, nm, 10));
    push("st_payment", `Sales tax payment for ${name}`, iso(ny, nm, 15));
    push("st_return", `Sales tax return for ${name}`, iso(ny, nm, 18));
  }

  const [ty] = to.split("-").map(Number) as [number];
  for (let year = fy; year <= ty; year++) {
    const instalments: [string, number][] = [
      [iso(year, 3, 25), 3],
      [iso(year, 6, 15), 4],
      [iso(year, 9, 25), 1],
      [iso(year, 12, 25), 2],
    ];
    for (const [due, n] of instalments) {
      push("advance_tax", `Advance tax (s.147), tax year ${taxYearOf(due)}, instalment ${n} of 4`, due);
    }
    // Tax year Y ends on 30 June Y: individuals and AOPs file by 30 September, companies by 31 December.
    push("it_return_individual", `Income tax return, tax year ${year}`, iso(year, 9, 30));
    push("it_return_company", `Income tax return, tax year ${year}`, iso(year, 12, 31));
  }

  return out.sort((a, b) => a.due_date.localeCompare(b.due_date) || a.title.localeCompare(b.title));
}

export type DeadlineState = "done" | "overdue" | "soon" | "later";

/** Overdue once the day has passed; "soon" within 7 days, the day itself included. */
export function deadlineState(due: string, today: string, doneAt: string | null): DeadlineState {
  if (doneAt) return "done";
  if (due < today) return "overdue";
  return due <= addDays(today, 7) ? "soon" : "later";
}

export function addDays(day: string, days: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}
