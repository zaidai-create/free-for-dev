import { Landmark } from "lucide-react";
import type { Metadata } from "next";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { Donut } from "@/components/charts";
import { CountUp } from "@/components/motion";
import { Badge, EmptyState, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import type { Tone } from "@/lib/labels";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Bank Reconciliation" };

const LINE: Record<string, { label: string; tone: Tone }> = {
  unmatched: { label: "Awaiting confirmation", tone: "warn" },
  matched: { label: "Matched", tone: "good" },
  exception: { label: "Exception", tone: "bad" },
  ignored: { label: "Ignored", tone: "neutral" },
};

export default async function ReconciliationPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client: wanted } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const supabase = await getSupabase();
  const [linesR, tasksR] = await Promise.all([
    supabase
      .from("bank_transactions")
      .select("id, txn_date, description, amount_paisa, balance_paisa, status, note, bank_matches(status, confidence, reasoning, invoices(number, counterparty))")
      .eq("client_id", client)
      .order("txn_date", { ascending: false })
      .limit(200),
    supabase.from("agent_tasks").select("id").eq("client_id", client).eq("agent", "bank_reconciliation").in("status", ["queued", "running"]),
  ]);
  const lines = linesR.data ?? [];
  const count = (s: string) => lines.filter((l) => l.status === s).length;
  const done = count("matched") + count("ignored");
  const completion = lines.length ? done / lines.length : 0;

  return (
    <>
      <PageHeader
        title="Bank Reconciliation"
        lead="Statement lines matched to invoices and bills. Each match waits for a person, with its settlement entry."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={(tasksR.data ?? []).length > 0} />
            <ClientPicker clients={clients} value={client} all={false} />
          </div>
        }
      />
      <div className="mb-8 grid gap-5 md:grid-cols-[260px_minmax(0,1fr)]">
        <Panel className="flex flex-col items-center justify-center p-5">
          <div className="relative grid place-items-center">
            <Donut value={completion} label={`${Math.round(completion * 100)} percent reconciled`} />
            <CountUp value={completion * 100} format="percent" className="num absolute text-[28px] font-bold" />
          </div>
          <p className="mt-2 font-semibold">Reconciled</p>
          <p className="text-[13px] text-muted">
            {done} of {lines.length} lines
          </p>
        </Panel>
        <Panel className="grid content-between gap-5 p-5">
          <dl className="grid grid-cols-3 gap-3">
            {[
              ["Matched", count("matched"), "text-good"],
              ["Awaiting confirmation", count("unmatched"), "text-warn"],
              ["Exceptions", count("exception"), "text-bad"],
            ].map(([label, n, tone]) => (
              <div key={label as string} className="rounded-2xl bg-sunken px-4 py-3">
                <dt className="text-[13px] text-muted">{label}</dt>
                <dd className={`num text-[28px] font-bold ${tone as string}`}>{n}</dd>
              </div>
            ))}
          </dl>
          <div>
            <p className="mb-2 text-sm text-muted">Upload a new statement on the Documents page, or re-run matching now.</p>
            <RunAgent agent="bank_reconciliation" clients={clients} clientId={client} label="Run reconciliation" />
          </div>
        </Panel>
      </div>
      <Section title="Statement lines">
        <Panel>
          {lines.length === 0 ? (
            <EmptyState icon={Landmark} title="No bank lines yet">
              Upload a bank statement (PDF or CSV) on the Documents page.
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>Date</th>
                    <th className={th}>Description</th>
                    <th className={`${th} text-right`}>Amount</th>
                    <th className={th}>Matched to</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {lines.map((l) => {
                    const match = l.bank_matches.find((m) => m.status !== "rejected");
                    return (
                      <tr key={l.id}>
                        <td className={`${td} num whitespace-nowrap text-muted`}>{formatDate(l.txn_date)}</td>
                        <td className={td}>{l.description}</td>
                        <td className={`${td} num text-right font-medium ${l.amount_paisa > 0 ? "text-good" : ""}`}>
                          {l.amount_paisa > 0 ? "+" : ""}
                          {formatPaisa(l.amount_paisa)}
                        </td>
                        <td className={td}>
                          {match?.invoices ? (
                            <span>
                              {match.invoices.number} <span className="text-muted">· {match.invoices.counterparty}</span>
                            </span>
                          ) : match ? (
                            <span className="text-muted">{match.reasoning?.split(".")[0]}</span>
                          ) : (
                            <span className="text-bad">{l.note ?? "–"}</span>
                          )}
                        </td>
                        <td className={td}>
                          <Badge tone={LINE[l.status]?.tone}>{LINE[l.status]?.label}</Badge>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </Section>
    </>
  );
}
