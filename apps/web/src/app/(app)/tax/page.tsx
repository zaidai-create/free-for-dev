import { CalendarClock, CircleAlert, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { RuleForm } from "@/components/rule-form";
import { Badge, EmptyState, PageHeader, Panel, Section } from "@/components/ui";
import { pickClient, previousMonth, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Tax Preparation" };

type Figure = { label: string; amount_paisa: number; source: string };

export default async function TaxPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client: wanted } = await searchParams;
  const viewer = await getViewer();
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const supabase = await getSupabase();
  const [rulesR, papersR, deadlinesR, busyR, roleR] = await Promise.all([
    supabase.from("tax_rules").select("*").or(`client_id.eq.${client},client_id.is.null`).order("status").order("code"),
    supabase.from("tax_workpapers").select("*").eq("client_id", client).order("created_at", { ascending: false }).limit(3),
    supabase.from("compliance_deadlines").select("id, title, due_date, done_at").eq("client_id", client).order("due_date"),
    supabase.from("agent_tasks").select("id").eq("client_id", client).in("agent", ["tax_preparation", "orchestrator"]).in("status", ["queued", "running"]),
    supabase.from("client_members").select("role").eq("client_id", client).eq("user_id", viewer.id).maybeSingle(),
  ]);
  const canApprove = viewer.isAdmin || roleR.data?.role === "reviewer";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date());

  return (
    <>
      <PageHeader
        title="Tax Preparation"
        lead="Draft workpapers from posted entries and CA-approved rules. Nothing is filed: filing stays with the authorised professional."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={(busyR.data ?? []).length > 0} />
            <ClientPicker clients={clients} value={client} all={false} />
          </div>
        }
      />
      <Panel className="mb-6 flex flex-wrap items-center gap-4 p-5">
        <p className="flex-1 text-muted">Prepare a draft workpaper for one month. It goes to the Approval Center for the CA.</p>
        <RunAgent agent="tax_preparation" clients={clients} clientId={client} label="Prepare workpaper" withMonth defaultMonth={previousMonth()} />
      </Panel>

      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div>
          <Section title="Draft workpapers">
            {(papersR.data ?? []).length === 0 ? (
              <Panel>
                <EmptyState icon={Scale} title="No workpapers yet" />
              </Panel>
            ) : (
              <div className="flex flex-col gap-4">
                {(papersR.data ?? []).map((w) => (
                  <Panel key={w.id} className="p-5">
                    <div className="mb-3 flex flex-wrap items-center gap-2">
                      <p className="flex-1 font-semibold">{w.title}</p>
                      <Badge tone={w.status === "approved" ? "good" : w.status === "discarded" ? "neutral" : "warn"}>
                        {w.status === "approved" ? "Reviewed by CA" : w.status === "discarded" ? "Discarded" : "Draft, awaiting CA"}
                      </Badge>
                    </div>
                    <dl className="divide-y divide-line text-sm">
                      {(w.figures as Figure[]).map((f) => (
                        <div key={f.label} className="flex flex-wrap justify-between gap-x-4 py-2">
                          <dt>
                            {f.label}
                            <span className="block text-xs text-muted">{f.source}</span>
                          </dt>
                          <dd className="num font-semibold">{formatPaisa(f.amount_paisa)}</dd>
                        </div>
                      ))}
                    </dl>
                    {[...(w.review_flags as string[])].map((flag) => (
                      <p key={flag} className="mt-2 flex gap-2 text-sm text-warn">
                        <CircleAlert size={16} className="mt-0.5 shrink-0" aria-hidden /> {flag}
                      </p>
                    ))}
                    {(w.missing_documents as { memo: string }[]).length ? (
                      <p className="mt-2 text-sm text-muted">
                        Missing documents: {(w.missing_documents as { memo: string }[]).map((m) => m.memo).join("; ")}
                      </p>
                    ) : null}
                  </Panel>
                ))}
              </div>
            )}
          </Section>
          <Section title="Tax rules" aside="Rates are entered by the CA, never assumed">
            <Panel>
              <ul className="divide-y divide-line">
                {(rulesR.data ?? []).map((r) => (
                  <li key={r.id} className="px-5 py-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="flex-1 font-semibold">
                        {r.name} <span className="font-mono text-xs text-muted">{r.code}</span>
                      </p>
                      {r.status === "approved" ? (
                        <Badge tone="good">{(r.rate_basis_points ?? 0) / 100}% approved</Badge>
                      ) : (
                        <Badge tone="warn">Needs CA approval</Badge>
                      )}
                    </div>
                    <p className="mt-1 text-[13px] text-muted">
                      {r.client_id ? "This client" : "All clients"} · from {formatDate(r.effective_from)}
                      {r.source_note ? ` · ${r.source_note}` : ""}
                    </p>
                    {r.status !== "approved" && canApprove ? (
                      <div className="mt-3">
                        <RuleForm ruleId={r.id} />
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </Panel>
          </Section>
        </div>
        <Section title="Deadlines" aside={<Link href={`/compliance?client=${client}`} className="text-sm font-medium text-accent hover:underline">Calendar</Link>}>
          <Panel>
            {(deadlinesR.data ?? []).length === 0 ? (
              <p className="px-5 py-5 text-muted">No deadlines entered for this client.</p>
            ) : (
              <ul className="divide-y divide-line">
                {(deadlinesR.data ?? []).map((d) => {
                  const late = !d.done_at && d.due_date < today;
                  return (
                    <li key={d.id} className="flex gap-3 px-5 py-3">
                      <CalendarClock size={18} className={late ? "text-bad" : "text-accent"} aria-hidden />
                      <div className="min-w-0">
                        <p className="text-sm font-medium">{d.title}</p>
                        <p className={`num text-xs ${late ? "text-bad" : "text-muted"}`}>
                          {d.done_at ? "Done" : `Due ${formatDate(d.due_date)}`}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </Section>
      </div>
    </>
  );
}
