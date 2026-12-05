// Budget against the posted ledger. Amounts are integer paisa in each account's natural
// direction: income earned, expense spent.

import { type MovementRow, natural } from "./ledger";

export type BudgetRow = { account_id: string; amount_paisa: number };
export type PlAccount = { id: string; code: string; name: string; type: "income" | "expense" };

export type VarianceLine = {
  accountId: string;
  code: string;
  name: string;
  type: "income" | "expense";
  budget: number;
  actual: number;
  /** Actual minus budget. */
  variance: number;
  /** True when the result is better than planned: more income, or less spent. Null with no budget and no actual. */
  better: boolean | null;
  /** Variance as a share of the budget; null without a budget. */
  share: number | null;
};

export type Totals = { budget: number; actual: number; variance: number };
export type BudgetReport = { income: VarianceLine[]; expense: VarianceLine[]; totals: { income: Totals; expense: Totals; profit: Totals } };

export function varianceLine(account: PlAccount, budget: number, actual: number): VarianceLine {
  const variance = actual - budget;
  const better = budget === 0 && actual === 0 ? null : account.type === "income" ? variance >= 0 : variance <= 0;
  return {
    accountId: account.id,
    code: account.code,
    name: account.name,
    type: account.type,
    budget,
    actual,
    variance,
    better,
    share: budget === 0 ? null : variance / budget,
  };
}

const total = (lines: VarianceLine[]): Totals => {
  const budget = lines.reduce((s, l) => s + l.budget, 0);
  const actual = lines.reduce((s, l) => s + l.actual, 0);
  return { budget, actual, variance: actual - budget };
};

/**
 * Lines for every income and expense account with a budget or an actual in the period, in code
 * order, with totals and the net profit (income less expenses).
 */
export function budgetReport(accounts: PlAccount[], budgets: BudgetRow[], movements: MovementRow[]): BudgetReport {
  const planned = new Map<string, number>();
  for (const b of budgets) planned.set(b.account_id, (planned.get(b.account_id) ?? 0) + b.amount_paisa);
  const actual = new Map<string, number>();
  for (const m of movements) {
    if (m.account_type !== "income" && m.account_type !== "expense") continue;
    actual.set(m.account_id, (actual.get(m.account_id) ?? 0) + natural(m.account_type, m.debit_paisa, m.credit_paisa));
  }
  const lines = accounts
    .filter((a) => planned.has(a.id) || actual.has(a.id))
    .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }))
    .map((a) => varianceLine(a, planned.get(a.id) ?? 0, actual.get(a.id) ?? 0));
  const income = lines.filter((l) => l.type === "income");
  const expense = lines.filter((l) => l.type === "expense");
  const ti = total(income);
  const te = total(expense);
  const profitBudget = ti.budget - te.budget;
  const profitActual = ti.actual - te.actual;
  return {
    income,
    expense,
    totals: { income: ti, expense: te, profit: { budget: profitBudget, actual: profitActual, variance: profitActual - profitBudget } },
  };
}

/** The tax year's first month (July) for a month given as YYYY-MM-01. */
export function taxYearStart(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return `${m >= 7 ? y : y - 1}-07-01`;
}

/** The last day of a month given as YYYY-MM-01. */
export function monthEnd(month: string): string {
  const [y, m] = month.split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}

/** Months from `month` to the end of its tax year (June), both included: 1 for June, 12 for July. */
export function monthsToYearEnd(month: string): number {
  const m = Number(month.slice(5, 7));
  return m >= 7 ? 19 - m : 7 - m;
}
