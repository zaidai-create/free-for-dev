import { BookOpen, FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { ClientPicker } from "@/components/agent-controls";
import { Badge, EmptyState, PageHeader, Panel } from "@/components/ui";
import { journalStatus, pickClient, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";
import { ReverseForm } from "./reverse-form";

export const metadata: Metadata = { title: "Bookkeeping" };

const FILTERS = [
  ["draft", "Awaiting approval"],
  ["posted", "Posted"],
  ["rejected", "Rejected"],
  ["reversed", "Reversed"],
  ["all", "All"],
] as const;

export default async function BookkeepingPage({
  searchParams,
}: {
  searchParams: Promise<{ client?: string; status?: string; entry?: string }>;
}) {
  const { client: wanted, status = "draft", entry } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted);
  const supabase = await getSupabase();
  let query = supabase
    .from("journal_entries")
    .select(
      "id, entry_date, memo, status, total_paisa, confidence, reasoning, flags, source_document_id, reversal_of, clients(name), journal_lines(id, line_no, debit_paisa, credit_paisa, description, accounts(code, name))",
    )
    .order("entry_date", { ascending: false })
    .limit(60);
  if (client) query = query.eq("client_id", client);
  if (entry) query = query.eq("id", entry);
  else if (status !== "all") query = query.eq("status", status as "draft" | "posted" | "rejected" | "reversed");
  const { data, error } = await query;
  if (error) throw new Error("Entries could not be loaded.");
  // A reversed entry names the entry that undid it, with the date and the reviewer's reason.
  const reversedIds = data.filter((e) => e.status === "reversed").map((e) => e.id);
  const reversals = new Map<string, { id: string; entry_date: string; reasoning: string | null }>();
  if (reversedIds.length) {
    const { data: rows, error: reversalError } = await supabase
      .from("journal_entries")
      .select("id, entry_date, reasoning, reversal_of")
      .in("reversal_of", reversedIds);
    if (reversalError) throw new Error("Entries could not be loaded.");
    for (const r of rows) if (r.reversal_of) reversals.set(r.reversal_of, r);
  }
  const qs = (s: string) => `/bookkeeping?status=${s}${client ? `&client=${client}` : ""}`;

  return (
    <>
      <PageHeader
        title="Bookkeeping"
        lead="Draft entries from the Bookkeeping and Reconciliation agents, with their reasoning and source."
        action={<ClientPicker clients={clients} value={client} />}
      />
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Entry status">
        {FILTERS.map(([key, label]) => (
          <Link
            key={key}
            href={qs(key)}
            role="tab"
            aria-selected={!entry && status === key}
            className={`rounded-full px-4 py-2 text-sm font-medium ${!entry && status === key ? "glow-button text-white" : "card hover:text-accent"}`}
          >
            {label}
          </Link>
        ))}
      </div>
      {data.length === 0 ? (
        <Panel>
          <EmptyState icon={BookOpen} title="No entries here">
            Entries appear when documents are read and the Bookkeeping agent drafts them.
          </EmptyState>
        </Panel>
      ) : (
        <div className="flex flex-col gap-3">
          {data.map((e) => {
            const flags = (e.flags ?? []) as string[];
            const lines = [...e.journal_lines].sort((a, b) => a.line_no - b.line_no);
            const reversal = reversals.get(e.id);
            return (
              <details key={e.id} open={Boolean(entry)} className="card group overflow-hidden">
                <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1 px-5 py-4 hover:bg-sunken/40">
                  <span className="num w-24 text-sm text-muted">{formatDate(e.entry_date)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{e.memo}</span>
                    <span className="text-xs text-muted">{e.clients?.name}</span>
                  </span>
                  {flags.length ? <Badge tone="warn">{flags.length} flag{flags.length > 1 ? "s" : ""}</Badge> : null}
                  {e.confidence !== null ? <span className="num text-xs text-muted">{Math.round(Number(e.confidence) * 100)}% sure</span> : null}
                  <span className="num w-32 text-right font-semibold">{formatPaisa(e.total_paisa)}</span>
                  <Badge tone={journalStatus[e.status]?.tone}>{journalStatus[e.status]?.label}</Badge>
                </summary>
                <div className="border-t border-line px-5 py-4">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="text-left text-[13px] text-muted">
                        <th className="pb-2 font-medium">Account</th>
                        <th className="pb-2 font-medium">Note</th>
                        <th className="pb-2 text-right font-medium">Debit</th>
                        <th className="pb-2 text-right font-medium">Credit</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((l) => (
                        <tr key={l.id} className="border-t border-line">
                          <td className="py-2">
                            <span className="font-mono text-xs text-muted">{l.accounts?.code}</span> {l.accounts?.name}
                          </td>
                          <td className="py-2 text-muted">{l.description}</td>
                          <td className="num py-2 text-right">{l.debit_paisa ? formatPaisa(l.debit_paisa) : ""}</td>
                          <td className="num py-2 text-right">{l.credit_paisa ? formatPaisa(l.credit_paisa) : ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {e.reasoning ? <p className="mt-3 text-sm"><span className="font-medium">Why: </span>{e.reasoning}</p> : null}
                  {reversal ? (
                    <p className="mt-3 text-sm" role="status">
                      <span className="font-medium">Reversed on {formatDate(reversal.entry_date)}</span>
                      {reversal.reasoning ? `: ${reversal.reasoning}` : ""}.{" "}
                      <Link href={`/bookkeeping?entry=${reversal.id}`} className="font-medium text-accent hover:underline">
                        Open the reversal
                      </Link>
                    </p>
                  ) : null}
                  {flags.map((f) => (
                    <p key={f} className="mt-1 text-sm text-warn">{f}</p>
                  ))}
                  <div className="mt-3 flex flex-wrap gap-4 text-sm">
                    {e.source_document_id ? (
                      <Link href={`/documents/${e.source_document_id}`} className="inline-flex items-center gap-1.5 font-medium text-accent hover:underline">
                        <FileText size={15} aria-hidden /> Source document
                      </Link>
                    ) : null}
                    {e.reversal_of ? (
                      <Link href={`/bookkeeping?entry=${e.reversal_of}`} className="font-medium text-accent hover:underline">
                        Entry this reverses
                      </Link>
                    ) : null}
                    {e.status === "draft" ? (
                      <Link href="/approvals" className="font-medium text-accent hover:underline">
                        Decide in the Approval Center
                      </Link>
                    ) : null}
                  </div>
                  {e.status === "posted" && !e.reversal_of ? (
                    <div className="mt-4 border-t border-line pt-4">
                      <ReverseForm entryId={e.id} memo={e.memo} />
                    </div>
                  ) : null}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </>
  );
}
