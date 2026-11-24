import { Wallet } from "lucide-react";
import type { Metadata } from "next";
import { ClientPicker } from "@/components/agent-controls";
import { EmptyState, Figure, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { type Forecast, SCENARIOS, type Scenario, buildForecast, lastWeek } from "@/lib/forecast";
import { formatDate, formatPaisa, todayInPakistan } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Cash Forecast" };

const CASH_ACCOUNTS = ["1100", "1110"];
/** Costs usually paid straight from the bank rather than through a supplier bill. */
const REGULAR_COST_ACCOUNTS = ["5200", "5300", "5500"];

const NAMES: Record<Scenario, string> = { base: "Expected", best: "Best case", worst: "Worst case" };
const COLOURS: Record<Scenario, string> = { base: "var(--color-accent)", best: "var(--color-good)", worst: "var(--color-bad)" };

function monthStart(iso: string, back: number): string {
  const d = new Date(`${iso.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - back);
  return d.toISOString().slice(0, 10);
}

export default async function ForecastPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client: wanted } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const today = todayInPakistan();

  if (!client) {
    return (
      <>
        <PageHeader title="Cash Forecast" />
        <Panel><EmptyState icon={Wallet} title="No clients yet" /></Panel>
      </>
    );
  }

  const supabase = await getSupabase();
  const from = monthStart(today, 3);
  const [ledgerR, invoicesR] = await Promise.all([
    supabase.rpc("ledger_monthly", { p_client_id: client, p_to: today }),
    supabase
      .from("invoices")
      .select("kind, counterparty, due_date, total_paisa, paid_paisa")
      .eq("client_id", client)
      .in("status", ["open", "partially_paid"])
      .is("deleted_at", null),
  ]);
  if (ledgerR.error || invoicesR.error) throw new Error("The forecast could not be loaded.");

  let openingCash = 0;
  let regular = 0;
  for (const row of ledgerR.data) {
    const net = Number(row.debit_paisa) - Number(row.credit_paisa);
    if (CASH_ACCOUNTS.includes(row.account_code)) openingCash += net;
    // The three full months before this one.
    if (REGULAR_COST_ACCOUNTS.includes(row.account_code) && row.month >= from && row.month < monthStart(today, 0)) regular += net;
  }
  const monthlyRegularCosts = Math.floor(Math.max(0, regular) / 300) * 100;
  const open = (kind: "receivable" | "payable") =>
    invoicesR.data
      .filter((i) => i.kind === kind)
      .map((i) => ({ counterparty: i.counterparty, dueDate: i.due_date, outstanding: Number(i.total_paisa) - Number(i.paid_paisa) }));

  const f = buildForecast({ today, openingCash, receivables: open("receivable"), payables: open("payable"), monthlyRegularCosts });
  const end = lastWeek(f);
  const dips = f.lowest.base.amount < 0;

  return (
    <>
      <PageHeader
        title="Cash Forecast"
        lead="The next 13 weeks of cash, worked out from open invoices, open bills and your regular costs. No guesses: every rule is listed below."
        action={<ClientPicker clients={clients} value={client} all={false} />}
      />

      <Panel className="mb-6">
        <dl className="grid divide-line sm:grid-cols-2 sm:divide-x xl:grid-cols-4">
          <Figure label="Cash and bank today" value={formatPaisa(openingCash)} note="From posted entries" tone={openingCash < 0 ? "bad" : undefined} />
          <Figure
            label="Lowest point (expected)"
            value={formatPaisa(f.lowest.base.amount)}
            note={f.lowest.base.week === 0 ? "Today" : `Week ${f.lowest.base.week}`}
            tone={dips ? "bad" : undefined}
          />
          <Figure label="In 13 weeks (expected)" value={formatPaisa(end.closing.base)} note={`Week ending ${formatDate(end.end)}`} />
          <Figure
            label="In 13 weeks (worst case)"
            value={formatPaisa(end.closing.worst)}
            note={`Best case ${formatPaisa(end.closing.best)}`}
            tone={end.closing.worst < 0 ? "bad" : end.closing.worst < openingCash / 4 ? "warn" : undefined}
          />
        </dl>
      </Panel>

      {dips ? (
        <p role="alert" className="mb-6 rounded-control bg-bad-soft px-4 py-3 text-sm text-bad">
          Cash is expected to go below zero in week {f.lowest.base.week}. Chase the overdue receivables or agree later dates for the
          largest bills before then.
        </p>
      ) : f.lowest.worst.amount < 0 ? (
        <p role="status" className="mb-6 rounded-control bg-warn-soft px-4 py-3 text-sm text-warn">
          In the worst case cash goes below zero in week {f.lowest.worst.week}. Keep an eye on the largest receivables due before
          then.
        </p>
      ) : null}

      <Section title="Week by week" aside={<Legend />}>
        <Panel className="mb-4 p-5">
          <Chart f={f} opening={openingCash} />
        </Panel>
        <Panel className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line">
              <tr>
                <th className={th}>Week</th>
                <th className={`${th} text-right`}>Money in</th>
                <th className={`${th} text-right`}>Money out</th>
                <th className={`${th} text-right`}>Expected balance</th>
                <th className={`${th} text-right`}>Best case</th>
                <th className={`${th} text-right`}>Worst case</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {f.weeks.map((w) => (
                <tr key={w.index}>
                  <td className={td}>
                    <span className="font-medium">Week {w.index}</span>
                    <span className="num ml-2 text-muted">{formatDate(w.start)}</span>
                  </td>
                  <td className={`${td} num text-right text-good`}>{formatPaisa(w.inflow.base)}</td>
                  <td className={`${td} num text-right`}>{formatPaisa(w.outflow.base)}</td>
                  <td className={`${td} num text-right font-semibold ${w.closing.base < 0 ? "text-bad" : ""}`}>{formatPaisa(w.closing.base)}</td>
                  <td className={`${td} num text-right text-muted`}>{formatPaisa(w.closing.best)}</td>
                  <td className={`${td} num text-right ${w.closing.worst < 0 ? "text-bad" : "text-muted"}`}>{formatPaisa(w.closing.worst)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>
      </Section>

      <Section title="How this is worked out">
        <Panel className="p-5">
          <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-muted">
            <li>Cash today is the balance of Cash in Hand (1100) and Bank Accounts (1110) from posted entries.</li>
            <li>Customers pay on the due date. Up to 30 days late: paid in week 1. 31 to 90 days late: week 4. More than 90 days late: not counted ({formatPaisa(f.doubtful)} left out).</li>
            <li>Supplier bills are paid on the due date; overdue bills in week 1.</li>
            <li>
              Regular costs of {formatPaisa(monthlyRegularCosts)} a month (the average of salaries, rent and bank charges over the
              last three full months) are spread evenly over the weeks.
            </li>
            <li>Best case: every customer pays, including the very late ones, in week 1 or on the due date.</li>
            <li>Worst case: customers pay two weeks late and only four fifths of what they owe; regular costs are a tenth higher.</li>
            <li>Approved entries only. Drafts waiting for approval are not in the books yet, so they are not in the forecast.</li>
          </ul>
        </Panel>
      </Section>
    </>
  );
}

function Legend() {
  return (
    <span className="flex flex-wrap gap-4">
      {SCENARIOS.map((s) => (
        <span key={s} className="inline-flex items-center gap-1.5">
          <span className="inline-block h-0.5 w-4 rounded" style={{ background: COLOURS[s] }} aria-hidden />
          {NAMES[s]}
        </span>
      ))}
    </span>
  );
}

/** Three balance lines over the 13 weeks, with zero marked when the range crosses it. */
function Chart({ f, opening }: { f: Forecast; opening: number }) {
  const W = 760, H = 220, L = 8, R = 8, T = 12, B = 24;
  const values = SCENARIOS.flatMap((s) => [opening, ...f.weeks.map((w) => w.closing[s])]);
  const min = Math.min(0, ...values), max = Math.max(...values, 1);
  const x = (i: number) => L + (i / f.weeks.length) * (W - L - R);
  const y = (v: number) => T + (1 - (v - min) / (max - min || 1)) * (H - T - B);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label="Cash balance over the next 13 weeks for the expected, best and worst cases">
      {min < 0 ? <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="var(--color-bad)" strokeDasharray="4 4" strokeWidth={1} /> : null}
      {SCENARIOS.map((s) => (
        <polyline
          key={s}
          fill="none"
          stroke={COLOURS[s]}
          strokeWidth={s === "base" ? 2.5 : 1.5}
          strokeDasharray={s === "base" ? undefined : "5 4"}
          points={[opening, ...f.weeks.map((w) => w.closing[s])].map((v, i) => `${x(i)},${y(v)}`).join(" ")}
        />
      ))}
      {f.weeks.map((w, i) => (
        <text key={w.index} x={x(i + 1)} y={H - 6} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
          {w.index}
        </text>
      ))}
    </svg>
  );
}
