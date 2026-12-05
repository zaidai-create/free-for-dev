import { FolderSearch, ShieldAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { Donut } from "@/components/charts";
import { CountUp } from "@/components/motion";
import { EmptyState, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { pickClient, previousMonth, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Audit Evidence" };

type Pack = {
  entries: { entry_id: string; date: string; memo: string; amount_paisa: number; document: string | null; approved_at: string | null }[];
  missing_evidence: { memo: string; amount_paisa: number; issue: string }[];
  inconsistencies: { memo?: string; issue: string }[];
  /** Missing in packages built before the unusual-entry checks were added. */
  anomalies?: Anomaly[];
  coverage: number;
  disclaimer: string;
};

type Anomaly = { entry_id: string; date: string; memo: string; amount_paisa: number; rule: string; issue: string };

const RULES: Record<string, string> = {
  round_sum: "Round sum",
  sunday: "Sunday",
  new_vendor: "New vendor",
  unusual_amount: "Unusual amount",
  repeat_payment: "Paid twice?",
};

export default async function AuditPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client: wanted } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const supabase = await getSupabase();
  const [packR, busyR] = await Promise.all([
    supabase.from("agent_outputs").select("title, body, created_at").eq("client_id", client).eq("kind", "audit_package").order("created_at", { ascending: false }).limit(1),
    supabase.from("agent_tasks").select("id").eq("client_id", client).in("agent", ["audit_evidence", "orchestrator"]).in("status", ["queued", "running"]),
  ]);
  const out = packR.data?.[0];
  const pack = out?.body as Pack | undefined;
  const anomalies = pack?.anomalies ?? [];

  return (
    <>
      <PageHeader
        title="Audit Evidence"
        lead="Every posted entry linked to its source document and approval, with gaps and inconsistencies listed."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={(busyR.data ?? []).length > 0} />
            <ClientPicker clients={clients} value={client} all={false} />
          </div>
        }
      />
      <Panel className="mb-6 flex flex-wrap items-center gap-4 p-5">
        <p className="flex-1 text-muted">Build a support package for one month.</p>
        <RunAgent agent="audit_evidence" clients={clients} clientId={client} label="Build package" withMonth defaultMonth={previousMonth()} />
      </Panel>
      {!pack ? (
        <Panel>
          <EmptyState icon={FolderSearch} title="No package yet" />
        </Panel>
      ) : (
        <>
          <div className="mb-6 grid gap-5 md:grid-cols-[240px_minmax(0,1fr)]">
            <Panel className="flex flex-col items-center p-5">
              <div className="relative grid place-items-center">
                <Donut value={pack.coverage} label={`${Math.round(pack.coverage * 100)} percent of entries have a document`} />
                <CountUp value={pack.coverage * 100} format="percent" className="num absolute text-[28px] font-bold" />
              </div>
              <p className="mt-2 font-semibold">Evidence coverage</p>
              <p className="text-[13px] text-muted">{pack.entries.length} posted entries</p>
            </Panel>
            <Panel className="p-5">
              <p className="font-semibold">{out?.title}</p>
              <p className="text-sm text-muted">Built {out ? formatDate(out.created_at) : ""}</p>
              <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-2xl bg-sunken px-4 py-3">
                  <dt className="text-[13px] text-muted">Missing evidence</dt>
                  <dd className={`num text-[26px] font-bold ${pack.missing_evidence.length ? "text-bad" : "text-good"}`}>{pack.missing_evidence.length}</dd>
                </div>
                <div className="rounded-2xl bg-sunken px-4 py-3">
                  <dt className="text-[13px] text-muted">Inconsistencies</dt>
                  <dd className={`num text-[26px] font-bold ${pack.inconsistencies.length ? "text-warn" : "text-good"}`}>{pack.inconsistencies.length}</dd>
                </div>
                {pack.anomalies ? (
                  <div className="rounded-2xl bg-sunken px-4 py-3">
                    <dt className="text-[13px] text-muted">Unusual entries</dt>
                    <dd className={`num text-[26px] font-bold ${anomalies.length ? "text-warn" : "text-good"}`}>{anomalies.length}</dd>
                  </div>
                ) : null}
              </dl>
              <p className="mt-4 flex gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[13px] text-warn">
                <ShieldAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {pack.disclaimer}
              </p>
            </Panel>
          </div>
          {pack.missing_evidence.length || pack.inconsistencies.length ? (
            <Section title="Needs attention">
              <Panel>
                <ul className="divide-y divide-line text-sm">
                  {[...pack.missing_evidence, ...pack.inconsistencies].map((i, n) => (
                    <li key={n} className="px-5 py-3">
                      <span className="font-medium">{i.issue}</span>
                      {i.memo ? <span className="text-muted"> · {i.memo}</span> : null}
                    </li>
                  ))}
                </ul>
              </Panel>
            </Section>
          ) : null}
          {anomalies.length ? (
            <Section title="Unusual entries">
              <Panel>
                <p className="border-b border-line px-5 py-3 text-[13px] text-muted">
                  Found by plain rules, not AI: round sums, Sunday dates, new vendors, amounts far above a vendor&apos;s usual and the same amount paid twice in a week. Each is a prompt to look, not a finding of error.
                </p>
                <ul className="divide-y divide-line text-sm">
                  {anomalies.map((a, n) => (
                    <li key={`${a.entry_id}-${a.rule}-${n}`} className="flex flex-wrap items-baseline gap-x-3 gap-y-1 px-5 py-3">
                      <span className="rounded-full bg-warn-soft px-2.5 py-0.5 text-[12px] font-semibold text-warn">{RULES[a.rule] ?? a.rule}</span>
                      <span className="num text-muted">{formatDate(a.date)}</span>
                      <span className="min-w-0 flex-1 font-medium">{a.issue}</span>
                      <Link href={`/bookkeeping?entry=${a.entry_id}`} className="text-muted hover:text-accent hover:underline">
                        {a.memo} · <span className="num whitespace-nowrap">{formatPaisa(a.amount_paisa)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            </Section>
          ) : null}
          <Section title="Entries and their evidence">
            <Panel>
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[760px] text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      <th className={th}>Date</th>
                      <th className={th}>Entry</th>
                      <th className={`${th} text-right`}>Amount</th>
                      <th className={th}>Source document</th>
                      <th className={th}>Approved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {pack.entries.map((e) => (
                      <tr key={e.entry_id}>
                        <td className={`${td} num text-muted`}>{formatDate(e.date)}</td>
                        <td className={td}>
                          <Link href={`/bookkeeping?entry=${e.entry_id}`} className="hover:underline">
                            {e.memo}
                          </Link>
                        </td>
                        <td className={`${td} num text-right`}>{formatPaisa(e.amount_paisa)}</td>
                        <td className={td}>{e.document ?? <span className="text-bad">None</span>}</td>
                        <td className={`${td} num text-muted`}>{e.approved_at ? formatDate(e.approved_at) : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Panel>
          </Section>
        </>
      )}
    </>
  );
}
