import { ArrowLeft, CircleAlert, ExternalLink } from "lucide-react";
import { providerLabel } from "@/lib/labels";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AutoRefresh } from "@/components/agent-controls";
import { Badge, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { documentStatus, journalStatus } from "@/lib/agent-data";
import { formatDate, formatDateTime, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Document" };

const FIELDS: [string, string][] = [
  ["vendor_name", "From"], ["vendor_ntn", "NTN"], ["customer_name", "To"], ["invoice_number", "Number"],
  ["invoice_date", "Date"], ["due_date", "Due"], ["subtotal_paisa", "Subtotal"], ["tax_paisa", "Tax"], ["total_paisa", "Total"],
];
const CONFIDENCE_KEY: Record<string, string> = { subtotal_paisa: "subtotal", tax_paisa: "tax", total_paisa: "total" };

export default async function DocumentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await getSupabase();
  const [docR, extR, entriesR, taskR] = await Promise.all([
    supabase.from("documents").select("*, clients(name)").eq("id", id).maybeSingle(),
    supabase.from("document_extractions").select("*").eq("document_id", id).maybeSingle(),
    supabase.from("journal_entries").select("id, memo, status, total_paisa, entry_date").eq("source_document_id", id),
    supabase.from("agent_tasks").select("id, status").eq("document_id", id).order("created_at", { ascending: false }).limit(1),
  ]);
  const doc = docR.data;
  if (!doc) notFound();
  const ext = extR.data;
  const signed = await supabase.storage.from("client-documents").createSignedUrl(doc.storage_path, 300);
  const url = signed.data?.signedUrl;
  const confidence = (ext?.field_confidence ?? {}) as Record<string, number>;
  const warnings = (ext?.warnings ?? []) as string[];
  const items = (ext?.line_items ?? []) as { description: string; quantity?: string; unit_price?: string; amount: string }[];
  const busy = doc.status === "uploaded" || doc.status === "processing";
  const value = (key: string): string => {
    const v = ext?.[key as keyof typeof ext];
    if (v === null || v === undefined || v === "") return "–";
    if (key.endsWith("_paisa")) return formatPaisa(Number(v));
    if (key.endsWith("_date")) return formatDate(String(v));
    return String(v);
  };

  return (
    <>
      <Link href="/documents" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> Documents
      </Link>
      <PageHeader
        title={doc.original_filename}
        lead={`${doc.clients?.name ?? ""} · received ${formatDateTime(doc.created_at)}`}
        action={
          <span className="flex items-center gap-2">
            <AutoRefresh active={busy} />
            <Badge tone={documentStatus[doc.status]?.tone}>{documentStatus[doc.status]?.label}</Badge>
          </span>
        }
      />
      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div>
          <Section title="What the agent read" aside={ext ? `${providerLabel(ext.provider)} · ${Math.round(Number(ext.overall_confidence ?? 0) * 100)}% overall` : undefined}>
            <Panel>
              {!ext ? (
                <p className="px-5 py-5 text-muted">{busy ? "The agent is reading this document." : "Nothing has been read from this document."}</p>
              ) : (
                <dl className="divide-y divide-line">
                  {FIELDS.map(([key, label]) => {
                    const c = confidence[CONFIDENCE_KEY[key] ?? key];
                    const missing = (ext.missing_fields ?? []).includes(CONFIDENCE_KEY[key] ?? key);
                    return (
                      <div key={key} className="flex items-center gap-4 px-5 py-2.5 text-sm">
                        <dt className="w-24 shrink-0 text-muted">{label}</dt>
                        <dd className={`num flex-1 font-medium ${missing ? "text-bad" : ""}`}>{missing ? "Missing" : value(key)}</dd>
                        {c !== undefined ? (
                          <span className={`num rounded-full px-2 py-0.5 text-xs font-medium ${c >= 0.85 ? "bg-good-soft text-good" : c >= 0.7 ? "bg-warn-soft text-warn" : "bg-bad-soft text-bad"}`}>
                            {Math.round(c * 100)}%
                          </span>
                        ) : null}
                      </div>
                    );
                  })}
                </dl>
              )}
            </Panel>
          </Section>
          {warnings.length || ext?.duplicate_of ? (
            <Section title="Warnings">
              <Panel className="p-5">
                <ul className="flex flex-col gap-2 text-sm">
                  {warnings.map((w) => (
                    <li key={w} className="flex gap-2">
                      <CircleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />
                      {w}
                    </li>
                  ))}
                  {ext?.duplicate_of ? (
                    <li>
                      <Link href={`/documents/${ext.duplicate_of}`} className="font-medium text-accent hover:underline">
                        Open the document this may duplicate
                      </Link>
                    </li>
                  ) : null}
                </ul>
              </Panel>
            </Section>
          ) : null}
          {items.length ? (
            <Section title="Line items">
              <Panel>
                <table className="w-full text-sm">
                  <thead className="border-b border-line">
                    <tr>
                      <th className={th}>Description</th>
                      <th className={`${th} text-right`}>Qty</th>
                      <th className={`${th} text-right`}>Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {items.map((i, n) => (
                      <tr key={n}>
                        <td className={td}>{i.description}</td>
                        <td className={`${td} num text-right`}>{i.quantity ?? "–"}</td>
                        <td className={`${td} num text-right`}>{i.amount}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </Panel>
            </Section>
          ) : null}
          {(entriesR.data ?? []).length ? (
            <Section title="Entries from this document">
              <Panel>
                <ul className="divide-y divide-line">
                  {(entriesR.data ?? []).map((e) => (
                    <li key={e.id} className="flex items-center gap-3 px-5 py-3 text-sm">
                      <Link href={`/bookkeeping?entry=${e.id}`} className="flex-1 font-medium hover:underline">
                        {e.memo}
                      </Link>
                      <span className="num">{formatPaisa(e.total_paisa)}</span>
                      <Badge tone={journalStatus[e.status]?.tone}>{journalStatus[e.status]?.label}</Badge>
                    </li>
                  ))}
                </ul>
              </Panel>
            </Section>
          ) : null}
          {taskR.data?.[0] ? (
            <Link href={`/agents/${taskR.data[0].id}`} className="text-sm font-medium text-accent hover:underline">
              See how the agent processed it
            </Link>
          ) : null}
        </div>
        <Section
          title="Original"
          aside={
            url ? (
              <a href={url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                Open <ExternalLink size={13} aria-hidden />
              </a>
            ) : undefined
          }
        >
          <Panel className="overflow-hidden">
            {!url ? (
              <p className="px-5 py-5 text-muted">The original could not be loaded.</p>
            ) : doc.mime_type.startsWith("image/") ? (
              // eslint-disable-next-line @next/next/no-img-element -- a short-lived private signed URL
              <img src={url} alt={`Original of ${doc.original_filename}`} className="w-full bg-white object-contain" />
            ) : doc.mime_type === "application/pdf" ? (
              <iframe src={url} title={`Original of ${doc.original_filename}`} className="h-[640px] w-full bg-white" />
            ) : (
              <p className="px-5 py-5 text-muted">Open the original to view this file.</p>
            )}
          </Panel>
        </Section>
      </div>
    </>
  );
}
