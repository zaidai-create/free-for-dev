// Ledger maths on posted entries. Amounts are integer paisa; nothing here rounds.

export type AccountType = "asset" | "liability" | "equity" | "income" | "expense";

export const ACCOUNT_TYPES: { key: AccountType; label: string }[] = [
  { key: "asset", label: "Assets" },
  { key: "liability", label: "Liabilities" },
  { key: "equity", label: "Equity" },
  { key: "income", label: "Income" },
  { key: "expense", label: "Expenses" },
];

/** Assets and expenses grow with debits; liabilities, equity and income with credits. */
export function normalSide(type: AccountType): "debit" | "credit" {
  return type === "asset" || type === "expense" ? "debit" : "credit";
}

/** A movement on an account, in its natural direction: positive means it grew. */
export function natural(type: AccountType, debit: number, credit: number): number {
  return normalSide(type) === "debit" ? debit - credit : credit - debit;
}

export type MovementRow = {
  account_id: string;
  account_code: string;
  account_name: string;
  account_type: AccountType;
  debit_paisa: number;
  credit_paisa: number;
};

export type TrialBalanceLine = {
  accountId: string;
  code: string;
  name: string;
  type: AccountType;
  /** Only one of the two is above zero: the side the account's net balance falls on. */
  debit: number;
  credit: number;
};

export type TrialBalance = { lines: TrialBalanceLine[]; totalDebit: number; totalCredit: number; balanced: boolean };

/**
 * Sums monthly movements per account and puts each account's net balance on its debit or credit
 * side. Accounts that net to nil are left out. Posted entries always balance, so the totals agree;
 * if they ever do not, `balanced` is false and the screen says so instead of hiding it.
 */
export function trialBalance(rows: MovementRow[]): TrialBalance {
  const byAccount = new Map<string, TrialBalanceLine & { net: number }>();
  for (const r of rows) {
    const line = byAccount.get(r.account_id) ?? {
      accountId: r.account_id, code: r.account_code, name: r.account_name, type: r.account_type, debit: 0, credit: 0, net: 0,
    };
    line.net += r.debit_paisa - r.credit_paisa;
    byAccount.set(r.account_id, line);
  }
  const lines = [...byAccount.values()]
    .filter((l) => l.net !== 0)
    .map(({ net, ...l }) => ({ ...l, debit: net > 0 ? net : 0, credit: net < 0 ? -net : 0 }))
    .sort((a, b) => a.code.localeCompare(b.code, "en", { numeric: true }));
  const totalDebit = lines.reduce((s, l) => s + l.debit, 0);
  const totalCredit = lines.reduce((s, l) => s + l.credit, 0);
  return { lines, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
}

/** One account's balance before a date, in its natural direction. */
export function openingBalance(rows: MovementRow[], accountId: string): number {
  return rows
    .filter((r) => r.account_id === accountId)
    .reduce((s, r) => s + natural(r.account_type, r.debit_paisa, r.credit_paisa), 0);
}

export type LedgerLine = { debit: number; credit: number };

/** Adds the running balance (natural direction) after each line, starting from the opening. */
export function withRunningBalance<T extends LedgerLine>(type: AccountType, opening: number, lines: T[]): (T & { balance: number })[] {
  let balance = opening;
  return lines.map((l) => {
    balance += natural(type, l.debit, l.credit);
    return { ...l, balance };
  });
}
