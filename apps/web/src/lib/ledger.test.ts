import { describe, expect, it } from "vitest";
import { type MovementRow, natural, normalSide, openingBalance, trialBalance, withRunningBalance } from "./ledger";

const row = (id: string, code: string, type: MovementRow["account_type"], debit: number, credit: number): MovementRow => ({
  account_id: id, account_code: code, account_name: `Account ${code}`, account_type: type, debit_paisa: debit, credit_paisa: credit,
});

describe("trial balance", () => {
  it("puts each account's net on its own side and balances", () => {
    // Sale on credit 100,000; cost 60,000 paid from bank; customer pays 40,000.
    const rows = [
      row("ar", "1200", "asset", 10_000_000, 4_000_000),
      row("sales", "4000", "income", 0, 10_000_000),
      row("cost", "5000", "expense", 6_000_000, 0),
      row("bank", "1100", "asset", 4_000_000, 6_000_000),
    ];
    const tb = trialBalance(rows);
    expect(tb.lines.map((l) => [l.code, l.debit, l.credit])).toEqual([
      ["1100", 0, 2_000_000],
      ["1200", 6_000_000, 0],
      ["4000", 0, 10_000_000],
      ["5000", 6_000_000, 0],
    ]);
    expect(tb.totalDebit).toBe(12_000_000);
    expect(tb.totalCredit).toBe(12_000_000);
    expect(tb.balanced).toBe(true);
  });

  it("adds months together and leaves out accounts that net to nil", () => {
    const rows = [row("bank", "1100", "asset", 500, 0), row("bank", "1100", "asset", 0, 500), row("cap", "3000", "equity", 0, 0)];
    expect(trialBalance(rows).lines).toEqual([]);
  });

  it("says so when the totals do not agree", () => {
    const tb = trialBalance([row("bank", "1100", "asset", 700, 0), row("sales", "4000", "income", 0, 500)]);
    expect(tb.balanced).toBe(false);
    expect(tb.totalDebit - tb.totalCredit).toBe(200);
  });

  it("orders codes as numbers, so 2 comes before 10", () => {
    const tb = trialBalance([row("b", "10", "asset", 1, 0), row("a", "2", "asset", 1, 0), row("c", "3", "equity", 0, 2)]);
    expect(tb.lines.map((l) => l.code)).toEqual(["2", "3", "10"]);
  });
});

describe("account balances", () => {
  it("knows each type's natural side", () => {
    expect(normalSide("asset")).toBe("debit");
    expect(normalSide("expense")).toBe("debit");
    expect(normalSide("liability")).toBe("credit");
    expect(normalSide("equity")).toBe("credit");
    expect(normalSide("income")).toBe("credit");
    expect(natural("income", 100, 400)).toBe(300);
    expect(natural("asset", 100, 400)).toBe(-300);
  });

  it("works out the opening balance for one account only", () => {
    const rows = [row("bank", "1100", "asset", 900, 200), row("bank", "1100", "asset", 0, 100), row("sales", "4000", "income", 0, 900)];
    expect(openingBalance(rows, "bank")).toBe(600);
    expect(openingBalance(rows, "sales")).toBe(900);
    expect(openingBalance(rows, "none")).toBe(0);
  });

  it("carries the running balance from the opening", () => {
    const lines = withRunningBalance("asset", 1_000, [
      { debit: 500, credit: 0 },
      { debit: 0, credit: 2_000 },
      { debit: 300, credit: 0 },
    ]);
    expect(lines.map((l) => l.balance)).toEqual([1_500, -500, -200]);
    const income = withRunningBalance("income", 0, [{ debit: 0, credit: 700 }, { debit: 200, credit: 0 }]);
    expect(income.map((l) => l.balance)).toEqual([700, 500]);
  });
});
