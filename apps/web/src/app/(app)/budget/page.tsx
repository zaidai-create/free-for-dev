import { Target } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClientPicker } from "@/components/agent-controls";
import { EmptyState, PageHeader, Panel, Section, inputClass, td, th } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { type BudgetReport, type PlAccount, type VarianceLine, budgetReport, monthEnd, monthsToYearEnd, taxYearStart } from "@/lib/budget";
import { formatPaisa, formatPeriod, todayInPakistan } from "@/lib/format";
import type { MovementRow } from "@/lib/ledger";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { BudgetForm } from "./budget-form";

export const metadata: Metadata = { title: "Budget vs Actual" };

type Params = { client?: string; month?: string; scope?: string; edit?: string };

const isMonth = (v: string | undefined): v is string => /^\d{4}-(0[1-9]|1[0-2])$/.test(v ?? "");

export default async function BudgetPage({ searchParams }: { searchParams: Promise<Params> }) {
  const sp = await searchParams;
  const viewer = await getViewer();
  if (!viewer.isFirmUser) {
    return (
      <>
        <PageHeader title="Budget vs Actual" />
        <Panel>
          <EmptyState icon={Target} title="Budgets are kept by your accountants">
            Ask them for this month&apos;s figures, or see Financial Reports.
          </EmptyState>
        </Panel>
      </>
    );
  }

  const clients = await visibleClients();
  const client = pickClient(clients, sp.client, true);
  const month = `${isMonth(sp.month) ? sp.month : todayInPakistan().slice(0, 7)}-01`;
  const scope = sp.scope === "ytd" ? "ytd" : "month";
  const editing = sp.edit === "1";
  const from = scope === "ytd" ? taxYearStart(month) : month;
  const to = monthEnd(month);
  const href = (extra: Record<string, string>) =>
    `/budget?${new URLSearchParams({ client, month: month.slice(0, 7), scope, ...extra }).toString()}`;

  const supabase = await getSupabase();
  let accounts: PlAccount[] = [];
  let budgets: { account_id: string; amount_paisa: number; month: string }[] = [];
  let movements: MovementRow[] = [];
  let needsUpdate = false;
  if (client) {
    const [accountsR, budgetsR, movementsR] = await Promise.all([
      supabase.from("accounts").select("id, code, name, type").eq("client_id", client).eq("is_group", false).in("type", ["income", "expense"]).order("code"),
      supabase.from("budgets").select("account_id, amount_paisa, month").eq("client_id", client).gte("month", from).lte("month", month),
      supabase.rpc("ledger_monthly", { p_client_id: client, p_from: from, p_to: to }),
    ]);
    if (accountsR.error || movementsR.error) throw new Error("The budget could not be loaded.");
    // The live database before its update has no budgets table: show actuals and say why.
    if (budgetsR.error?.code === "PGRST205" || budgetsR.error?.code === "42P01") needsUpdate = true;
    else if (budgetsR.error) throw new Error("The budget could not be loaded.");
    accounts = accountsR.data.map((a) => ({ ...a, type: a.type as PlAccount["type"] }));
    budgets = (budgetsR.data ?? []).map((b) => ({ ...b, amount_paisa: Number(b.amount_paisa) }));
    movements = movementsR.data.map((r) => ({ ...r, debit_paisa: Number(r.debit_paisa), credit_paisa: Number(r.credit_paisa) }));
  }
  const report = budgetReport(accounts, budgets, movements);
  const hasBudget = budgets.length > 0;
  const period = scope === "ytd" ? `${formatPeriod(from)} to ${formatPeriod(month)}` : formatPeriod(month);

  return (
    <>
      <PageHeader
        title="Budget vs Actual"
        lead="The plan for each income and expense account against the posted ledger. Drafts waiting for approval are not counted."
        action={<ClientPicker clients={clients} value={client} all={false} />}
      />
      {needsUpdate ? (
        <Panel className="mb-5 p-5 text-sm">
          Budgets need a database update first. A partner runs it once (README: database updates). Actual figures are shown below.
        </Panel>
      ) : null}

      <Panel className="mb-5 p-5">
        <form action="/budget" className="flex flex-wrap items-end gap-3">
          <input type="hidden" name="client" value={client} />
          <input type="hidden" name="scope" value={scope} />
          {editing ? <input type="hidden" name="edit" value="1" /> : null}
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Month
            <input type="month" name="month" defaultValue={month.slice(0, 7)} className={`${inputClass} w-48`} />
          </label>
          <button type="submit" className="h-11 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-sunken">
            Show
          </button>
          <div className="ms-auto flex flex-wrap gap-2" role="tablist" aria-label="Period">
            {[
              { key: "month", label: "This month", url: href({ scope: "month" }) },
              { key: "ytd", label: "Tax year to date", url: href({ scope: "ytd" }) },
            ].map((t) => (
              <Link
                key={t.key}
                href={t.url}
                role="tab"
                aria-selected={!editing && scope === t.key}
                className={`rounded-full px-4 py-2 text-sm font-medium ${!editing && scope === t.key ? "glow-button text-white" : "card hover:text-accent"}`}
              >
                {t.label}
              </Link>
            ))}
            {needsUpdate ? null : (
              <Link
                href={href({ edit: "1", scope: "month" })}
                role="tab"
                aria-selected={editing}
                className={`rounded-full px-4 py-2 text-sm font-medium ${editing ? "glow-button text-white" : "card hover:text-accent"}`}
              >
                Set the budget
              </Link>
            )}
          </div>
        </form>
      </Panel>

      {!client ? (
        <Panel>
          <EmptyState icon={Target} title="No client to show">
            Add a client, or ask a partner to put you on a client&apos;s team.
          </EmptyState>
        </Panel>
      ) : editing && !needsUpdate ? (
        <Section title={`Budget for ${formatPeriod(month)}`}>
          <Panel className="p-5">
            <BudgetForm
              clientId={client}
              month={month}
              monthLabel={formatPeriod(month)}
              restOfYear={monthsToYearEnd(month)}
              accounts={accounts.map((a) => {
                const set = budgets.find((b) => b.account_id === a.id && b.month === month);
                return { ...a, rupees: set ? String(Math.round(set.amount_paisa / 100)) : "" };
              })}
            />
          </Panel>
        </Section>
      ) : report.income.length + report.expense.length === 0 ? (
        <Panel>
          <EmptyState icon={Target} title={`Nothing budgeted or posted for ${period}`}>
            {needsUpdate ? "Entries appear here once they are posted." : (
              <Link href={href({ edit: "1", scope: "month" })} className="font-medium text-accent hover:underline">
                Set the budget for {formatPeriod(month)}
              </Link>
            )}
          </EmptyState>
        </Panel>
      ) : (
        <>
          {!hasBudget && !needsUpdate ? (
            <Panel className="mb-5 p-5 text-sm">
              No budget for {period} yet, so only the actual figures are shown.{" "}
              <Link href={href({ edit: "1", scope: "month" })} className="font-medium text-accent hover:underline">
                Set the budget
              </Link>
            </Panel>
          ) : null}
          <VarianceTable report={report} period={period} />
        </>
      )}
    </>
  );
}

function VarianceRows({ lines }: { lines: VarianceLine[] }) {
  return lines.map((l) => (
    <tr key={l.accountId} className="border-b border-line hover:bg-sunken/40">
      <td className={td}>
        <span className="font-mono text-xs text-muted">{l.code}</span> {l.name}
      </td>
      <td className={`${td} num whitespace-nowrap text-right`}>{l.budget ? formatPaisa(l.budget) : <span className="text-muted">None</span>}</td>
      <td className={`${td} num whitespace-nowrap text-right`}>{formatPaisa(l.actual)}</td>
      <td className={`${td} num whitespace-nowrap text-right`}>
        <Verdict variance={l.variance} better={l.better} />
      </td>
      <td className={`${td} num hidden whitespace-nowrap text-right sm:table-cell`}>{l.share === null ? "" : `${Math.round(l.share * 100)}%`}</td>
    </tr>
  ));
}

function Verdict({ variance, better }: { variance: number; better: boolean | null }) {
  if (variance === 0 || better === null) return <span className="text-muted">On budget</span>;
  return (
    <span className={better ? "text-good" : "text-bad"}>
      {variance > 0 ? "+" : "-"}
      {formatPaisa(Math.abs(variance))}
      <span className="block text-xs">{better ? "Better" : "Worse"}</span>
    </span>
  );
}

function TotalRow({ label, totals, income }: { label: string; totals: { budget: number; actual: number; variance: number }; income: boolean }) {
  const better = totals.budget === 0 && totals.actual === 0 ? null : income ? totals.variance >= 0 : totals.variance <= 0;
  return (
    <tr className="border-b-2 border-line-strong bg-sunken/40 font-semibold">
      <td className={td}>{label}</td>
      <td className={`${td} num whitespace-nowrap text-right`}>{formatPaisa(totals.budget)}</td>
      <td className={`${td} num whitespace-nowrap text-right`}>{formatPaisa(totals.actual)}</td>
      <td className={`${td} num whitespace-nowrap text-right`}>
        <Verdict variance={totals.variance} better={better} />
      </td>
      <td className={`${td} hidden sm:table-cell`} />
    </tr>
  );
}

function VarianceTable({ report, period }: { report: BudgetReport; period: string }) {
  return (
    <Panel className="overflow-x-auto">
      <table className="w-full min-w-[520px] text-sm" aria-label={`Budget against actual, ${period}`}>
        <thead className="border-b border-line">
          <tr>
            <th className={th}>Account</th>
            <th className={`${th} text-right`}>Budget</th>
            <th className={`${th} text-right`}>Actual</th>
            <th className={`${th} text-right`}>Difference</th>
            <th className={`${th} hidden text-right sm:table-cell`}>Of budget</th>
          </tr>
        </thead>
        <tbody>
          {report.income.length ? (
            <>
              <VarianceRows lines={report.income} />
              <TotalRow label="Total income" totals={report.totals.income} income />
            </>
          ) : null}
          {report.expense.length ? (
            <>
              <VarianceRows lines={report.expense} />
              <TotalRow label="Total expenses" totals={report.totals.expense} income={false} />
            </>
          ) : null}
          <TotalRow label="Net profit" totals={report.totals.profit} income />
        </tbody>
      </table>
    </Panel>
  );
}
