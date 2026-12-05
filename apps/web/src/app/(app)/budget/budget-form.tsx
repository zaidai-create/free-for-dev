"use client";

import { Save } from "lucide-react";
import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { saveBudget, type BudgetState } from "./actions";

const initial: BudgetState = { error: null, message: null };

type Account = { id: string; code: string; name: string; type: "income" | "expense"; rupees: string };

export function BudgetForm({
  clientId,
  month,
  monthLabel,
  restOfYear,
  accounts,
}: {
  clientId: string;
  month: string;
  monthLabel: string;
  restOfYear: number;
  accounts: Account[];
}) {
  const [state, action, pending] = useActionState(saveBudget, initial);
  const groups = [
    { key: "income", label: "Income", rows: accounts.filter((a) => a.type === "income") },
    { key: "expense", label: "Expenses", rows: accounts.filter((a) => a.type === "expense") },
  ];
  return (
    <form action={action} className="flex flex-col gap-5">
      <input type="hidden" name="client_id" value={clientId} />
      <input type="hidden" name="month" value={month} />
      {groups.map((g) =>
        g.rows.length ? (
          <fieldset key={g.key} className="flex flex-col gap-2">
            <legend className="mb-2 font-semibold">{g.label}</legend>
            {g.rows.map((a) => (
              <label key={a.id} className="grid grid-cols-[minmax(0,1fr)_160px] items-center gap-3 text-sm">
                <span className="min-w-0 truncate">
                  <span className="font-mono text-xs text-muted">{a.code}</span> {a.name}
                </span>
                <span className="relative">
                  <span className="pointer-events-none absolute inset-y-0 start-3 flex items-center text-sm text-muted">Rs</span>
                  <input
                    name={`amount:${a.id}`}
                    defaultValue={a.rupees}
                    inputMode="numeric"
                    autoComplete="off"
                    aria-label={`${a.code} ${a.name}, budget in rupees`}
                    className={`${inputClass} num ps-10 text-right`}
                    placeholder="0"
                  />
                </span>
              </label>
            ))}
          </fieldset>
        ) : null,
      )}
      <div className="flex flex-wrap items-end gap-3 border-t border-line pt-4">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Apply to
          <select name="months" defaultValue="1" className={`${inputClass} w-72`}>
            <option value="1">{monthLabel} only</option>
            {restOfYear > 1 ? <option value={restOfYear}>{monthLabel} to June ({restOfYear} months)</option> : null}
            {restOfYear !== 12 ? <option value="12">{monthLabel} and the next 11 months</option> : null}
          </select>
        </label>
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          <Save size={16} strokeWidth={1.75} aria-hidden />
          {pending ? "Saving…" : "Save budget"}
        </button>
      </div>
      <p className="text-xs text-muted">Whole rupees. A blank box leaves that account as it is; 0 removes its budget.</p>
      {state.error ? (
        <p role="alert" className="text-sm text-bad">
          {state.error}
        </p>
      ) : state.message ? (
        <p role="status" className="text-sm font-medium text-good">
          {state.message}
        </p>
      ) : null}
    </form>
  );
}
