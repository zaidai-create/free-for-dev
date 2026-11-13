import { FileText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh, ClientPicker } from "@/components/agent-controls";
import { Badge, EmptyState, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { UploadForm } from "@/components/upload-form";
import { documentStatus, pickClient, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Documents" };

const TYPE: Record<string, string> = {
  invoice: "Sales invoice", bill: "Supplier bill", receipt: "Receipt", bank_statement: "Bank statement",
  other: "Other", unknown: "Not read yet",
};

function Confidence({ value }: { value: number | null }) {
  if (value === null) return <span className="text-faint">–</span>;
  const pct = Math.round(value * 100);
  const tone = pct >= 85 ? "bg-good" : pct >= 70 ? "bg-warn" : "bg-bad";
  return (
    <span className="flex items-center gap-2">
      <span className="h-1.5 w-16 overflow-hidden rounded-full bg-sunken">
        <span className={`block h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
      </span>
      <span className="num text-xs text-muted">{pct}%</span>
    </span>
  );
}

export default async function DocumentsPage({ searchParams }: { searchParams: Promise<{ client?: string; status?: string }> }) {
  const { client: wanted, status } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted);
  const supabase = await getSupabase();
  let query = supabase
    .from("documents")
    .select("id, original_filename, doc_type, status, created_at, clients(name), document_extractions!document_extractions_document_id_fkey(total_paisa, overall_confidence, vendor_name, invoice_number, provider)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (client) query = query.eq("client_id", client);
  if (status === "attention") query = query.in("status", ["needs_review", "failed"]);
  const { data, error } = await query;
  if (error) throw new Error("Documents could not be loaded.");
  const busy = data.some((d) => d.status === "uploaded" || d.status === "processing");

  return (
    <>
      <PageHeader
        title="Documents"
        lead="Upload what the client sends. The Document Intelligence agent reads it and hands it on."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={busy} />
            <ClientPicker clients={clients} value={client} />
          </div>
        }
      />
      <Section title="Upload">
        <Panel className="p-5">
          <UploadForm clients={clients} defaultClient={client} />
        </Panel>
      </Section>
      <Section
        title="Recent documents"
        aside={
          <span className="flex gap-3">
            <Link href={`/documents${client ? `?client=${client}` : ""}`} className={status ? "hover:text-ink" : "font-medium text-ink"}>
              All
            </Link>
            <Link href={`/documents?status=attention${client ? `&client=${client}` : ""}`} className={status ? "font-medium text-ink" : "hover:text-ink"}>
              Needs attention
            </Link>
          </span>
        }
      >
        <Panel>
          {data.length === 0 ? (
            <EmptyState icon={FileText} title="No documents here yet">
              Upload a bill, an invoice or a bank statement above.
            </EmptyState>
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[860px] text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>Document</th>
                    <th className={th}>Client</th>
                    <th className={th}>Type</th>
                    <th className={`${th} text-right`}>Total</th>
                    <th className={th}>Confidence</th>
                    <th className={th}>Status</th>
                    <th className={th}>Received</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {data.map((d) => {
                    const ext = d.document_extractions;
                    return (
                      <tr key={d.id} className="hover:bg-sunken/60">
                        <td className={td}>
                          <Link href={`/documents/${d.id}`} className="font-medium hover:underline">
                            {d.original_filename}
                          </Link>
                          {ext?.vendor_name ? (
                            <p className="text-xs text-muted">
                              {ext.vendor_name}
                              {ext.invoice_number ? ` · ${ext.invoice_number}` : ""}
                            </p>
                          ) : null}
                        </td>
                        <td className={td}>{d.clients?.name}</td>
                        <td className={td}>{TYPE[d.doc_type]}</td>
                        <td className={`${td} num text-right`}>{ext?.total_paisa != null ? formatPaisa(ext.total_paisa) : "–"}</td>
                        <td className={td}>
                          <Confidence value={ext?.overall_confidence ?? null} />
                        </td>
                        <td className={td}>
                          <Badge tone={documentStatus[d.status]?.tone}>{documentStatus[d.status]?.label}</Badge>
                        </td>
                        <td className={`${td} num text-muted`}>{formatDate(d.created_at)}</td>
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
