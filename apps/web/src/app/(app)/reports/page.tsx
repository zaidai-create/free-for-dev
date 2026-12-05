import { ChartColumn } from "lucide-react";
import { providerLabel } from "@/lib/labels";
import type { Metadata } from "next";
import { z } from "zod";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { CountUp, Item, Stagger } from "@/components/motion";
import { EmptyState, PageHeader, Panel, Section } from "@/components/ui";
import { pickClient, previousMonth, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Financial Reports" };

const line = z.object({ code: z.string().optional(), name: z.string().optional(), label: z.string().optional(), amount_paisa: z.number() });
const report = z.object({
  profit_and_loss: z.object({
    income: z.array(line), expenses: z.array(line), revenue_paisa: z.number(), gross_profit_paisa: z.number(),
    total_expenses_paisa: z.number(), net_profit_paisa: z.number(),
  }),
  balance_sheet: z.object({
    assets: z.array(line), liabilities: z.array(line), equity: z.array(line), retained_profit_paisa: z.number(),
    total_assets_paisa: z.number(), total_liabilities_paisa: z.number(), total_equity_paisa: z.number(), balances: z.boolean(),
  }),
  cash_flow: z.object({ opening_cash_paisa: z.number(), lines: z.array(line), net_movement_paisa: z.number(), closing_cash_paisa: z.number() }),
  kpis: z.object({
    revenue_paisa: z.number(), net_profit_paisa: z.number(), gross_margin_pct: z.number().nullable(),
    net_margin_pct: z.number().nullable(), current_ratio: z.number().nullable(), cash_paisa: z.number(),
  }),
  comparison: z.object({ revenue_paisa: z.number(), total_expenses_paisa: z.number(), net_profit_paisa: z.number() }),
  commentary: z.string(),
  basis: z.string(),
});

function Rows({ items, total, totalLabel }: { items: z.infer<typeof line>[]; total: number; totalLabel: string }) {
  return (
    <dl className="text-sm">
      {items.map((i) => (
        <div key={(i.code ?? "") + (i.name ?? i.label)} className="flex justify-between gap-4 border-b border-line px-5 py-2">
          <dt>
            {i.code ? <span className="mr-2 font-mono text-xs text-muted">{i.code}</span> : null}
            {i.name ?? i.label}
          </dt>
          <dd className="num">{formatPaisa(i.amount_paisa)}</dd>
        </div>
      ))}
      <div className="flex justify-between gap-4 px-5 py-2.5 font-semibold">
        <dt>{totalLabel}</dt>
        <dd className="num">{formatPaisa(total)}</dd>
      </div>
    </dl>
  );
}

function change(now: number, before: number): string {
  if (!before) return "no earlier figure";
  const pct = ((now - before) / Math.abs(before)) * 100;
  return `${pct >= 0 ? "+" : ""}${pct.toFixed(1)}% vs previous month`;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ client?: string; month?: string }> }) {
  const { client: wanted, month: rawMonth } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const month = /^\d{4}-\d{2}$/.test(rawMonth ?? "") ? rawMonth! : previousMonth();
  const supabase = await getSupabase();
  const [outR, busyR] = await Promise.all([
    supabase
      .from("agent_outputs")
      .select("body, created_at, provider, period_start, period_end")
      .eq("client_id", client)
      .eq("kind", "management_accounts")
      .eq("period_start", `${month}-01`)
      .order("created_at", { ascending: false })
      .limit(1),
    supabase.from("agent_tasks").select("id").eq("client_id", client).in("agent", ["financial_reporting", "orchestrator"]).in("status", ["queued", "running"]),
  ]);
  const out = outR.data?.[0];
  const parsed = out ? report.safeParse(out.body) : null;
  const r = parsed?.success ? parsed.data : null;

  return (
    <>
      <PageHeader
        title="Financial Reports"
        lead="Management accounts built only from posted entries. Drafts awaiting approval are never included."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={(busyR.data ?? []).length > 0} />
            <ClientPicker clients={clients} value={client} all={false} />
          </div>
        }
      />
      <Panel className="mb-6 flex flex-wrap items-end gap-3 p-5">
        <form className="flex flex-wrap items-end gap-3" action="/reports">
          <input type="hidden" name="client" value={client} />
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Month
            <input type="month" name="month" defaultValue={month} className="h-11 rounded-xl border border-line-strong bg-surface px-3" />
          </label>
          <button type="submit" className="h-11 rounded-xl border border-line-strong bg-surface px-4 text-sm font-semibold hover:bg-sunken">
            Show
          </button>
        </form>
        <span className="mx-2 hidden h-8 w-px bg-line sm:block" />
        <RunAgent agent="financial_reporting" clients={clients} clientId={client} label="Generate" withMonth defaultMonth={month} />
      </Panel>

      {!r ? (
        <Panel>
          <EmptyState icon={ChartColumn} title="No report for this month yet">
            Choose Generate, or run month-end from the Agent Workforce page.
          </EmptyState>
        </Panel>
      ) : (
        <>
          <Stagger className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Revenue", r.kpis.revenue_paisa, change(r.kpis.revenue_paisa, r.comparison.revenue_paisa)],
              ["Net profit", r.kpis.net_profit_paisa, change(r.kpis.net_profit_paisa, r.comparison.net_profit_paisa)],
              ["Cash and bank", r.kpis.cash_paisa, "at month end"],
            ].map(([label, value, note]) => (
              <Item key={label as string}>
                <Panel className="p-5">
                  <p className="text-sm text-muted">{label}</p>
                  <CountUp value={value as number} format="rupees" className="num block text-[28px] font-bold tracking-tight" />
                  <p className="text-[13px] text-muted">{note}</p>
                </Panel>
              </Item>
            ))}
            <Item>
              <Panel className="p-5">
                <p className="text-sm text-muted">Margins</p>
                <p className="num text-[28px] font-bold tracking-tight">{r.kpis.net_margin_pct ?? "–"}%</p>
                <p className="text-[13px] text-muted">
                  gross {r.kpis.gross_margin_pct ?? "–"}% · current ratio {r.kpis.current_ratio ?? "–"}
                </p>
              </Panel>
            </Item>
          </Stagger>

          <Section title="What moved" aside={`${out?.provider && out.provider !== "sandbox" ? `Written by ${providerLabel(out.provider)}` : "Sandbox summary"} · ${out ? formatDate(out.created_at) : ""}`}>
            <Panel className="p-5">
              <p className="max-w-3xl leading-7">{r.commentary}</p>
              <p className="mt-2 text-[13px] text-muted">{r.basis}</p>
            </Panel>
          </Section>

          <div className="grid gap-5 lg:grid-cols-2">
            <Section title="Profit and loss">
              <Panel>
                <p className="px-5 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Income</p>
                <Rows items={r.profit_and_loss.income} total={r.profit_and_loss.revenue_paisa} totalLabel="Total income" />
                <p className="px-5 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Expenses</p>
                <Rows items={r.profit_and_loss.expenses} total={r.profit_and_loss.total_expenses_paisa} totalLabel="Total expenses" />
                <div className="flex justify-between bg-accent-soft px-5 py-3 font-bold text-accent">
                  <span>{r.profit_and_loss.net_profit_paisa >= 0 ? "Net profit" : "Net loss"}</span>
                  <span className="num">{formatPaisa(r.profit_and_loss.net_profit_paisa)}</span>
                </div>
              </Panel>
            </Section>
            <Section title="Balance sheet" aside={r.balance_sheet.balances ? "Balances" : "Does not balance"}>
              <Panel>
                <p className="px-5 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Assets</p>
                <Rows items={r.balance_sheet.assets} total={r.balance_sheet.total_assets_paisa} totalLabel="Total assets" />
                <p className="px-5 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Liabilities</p>
                <Rows items={r.balance_sheet.liabilities} total={r.balance_sheet.total_liabilities_paisa} totalLabel="Total liabilities" />
                <p className="px-5 pt-3 text-xs font-semibold tracking-wide text-muted uppercase">Equity</p>
                <Rows
                  items={[...r.balance_sheet.equity, { label: "Profit to date", amount_paisa: r.balance_sheet.retained_profit_paisa }]}
                  total={r.balance_sheet.total_equity_paisa}
                  totalLabel="Total equity"
                />
              </Panel>
            </Section>
          </div>
          <Section title="Cash flow">
            <Panel>
              <Rows
                items={[{ label: "Opening cash and bank", amount_paisa: r.cash_flow.opening_cash_paisa }, ...r.cash_flow.lines]}
                total={r.cash_flow.closing_cash_paisa}
                totalLabel="Closing cash and bank"
              />
            </Panel>
          </Section>
        </>
      )}
    </>
  );
}
