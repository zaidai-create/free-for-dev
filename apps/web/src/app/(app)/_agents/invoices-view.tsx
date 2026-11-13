import { ArrowDownLeft, ArrowUpRight } from "lucide-react";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { Item, Stagger } from "@/components/motion";
import { Badge, EmptyState, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { formatDate, formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

const BUCKETS = ["Not yet due", "1-30 days", "31-60 days", "61-90 days", "Over 90 days"] as const;
const TONE = ["bg-good", "bg-warn", "bg-orange", "bg-bad", "bg-bad"];

function bucketOf(days: number): (typeof BUCKETS)[number] {
  if (days <= 0) return "Not yet due";
  if (days <= 30) return "1-30 days";
  if (days <= 60) return "31-60 days";
  if (days <= 90) return "61-90 days";
  return "Over 90 days";
}

export async function InvoicesView({ kind, client: wanted }: { kind: "receivable" | "payable"; client?: string }) {
  const clients = await visibleClients();
  const client = pickClient(clients, wanted);
  const supabase = await getSupabase();
  let query = supabase
    .from("invoices")
    .select("id, number, counterparty, issue_date, due_date, total_paisa, paid_paisa, status, clients(name), reminder_drafts(id, subject, body, status, created_at)")
    .eq("kind", kind)
    .in("status", ["open", "partially_paid"])
    .is("deleted_at", null)
    .order("due_date");
  if (client) query = query.eq("client_id", client);
  const [{ data }, tasksR] = await Promise.all([
    query,
    supabase.from("agent_tasks").select("id").eq("agent", "payables_receivables").in("status", ["queued", "running"]),
  ]);
  const today = new Date(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date()));
  const rows = (data ?? []).map((i) => {
    const days = Math.round((today.getTime() - new Date(i.due_date).getTime()) / 86400000);
    return { ...i, outstanding: i.total_paisa - i.paid_paisa, days, bucket: bucketOf(days) };
  });
  const totals = BUCKETS.map((b) => rows.filter((r) => r.bucket === b).reduce((s, r) => s + r.outstanding, 0));
  const total = totals.reduce((a, b) => a + b, 0);
  const overdue = total - totals[0]!;
  const receivable = kind === "receivable";
  const Icon = receivable ? ArrowDownLeft : ArrowUpRight;
  const reminders = rows.flatMap((r) =>
    r.reminder_drafts.map((d) => ({ ...d, invoice: r.number, counterparty: r.counterparty, client: r.clients?.name })),
  );

  return (
    <>
      <PageHeader
        title={receivable ? "Accounts Receivable" : "Accounts Payable"}
        lead={
          receivable
            ? "What customers owe, how late it is, and reminders drafted for a person to send."
            : "What the client owes suppliers and when it falls due. Payments are never made by an agent."
        }
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={(tasksR.data ?? []).length > 0} />
            <ClientPicker clients={clients} value={client} />
          </div>
        }
      />
      <Stagger className="mb-8 grid gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Item>
          <Panel className="p-5">
            <div className="mb-4 flex flex-wrap items-end gap-6">
              <div>
                <p className="text-sm text-muted">Outstanding</p>
                <p className="num text-[32px] font-bold tracking-tight">{formatPaisa(total)}</p>
              </div>
              <div>
                <p className="text-sm text-muted">Overdue</p>
                <p className={`num text-[24px] font-bold ${overdue ? "text-bad" : "text-good"}`}>{formatPaisa(overdue)}</p>
              </div>
            </div>
            <div className="flex h-3 w-full overflow-hidden rounded-full bg-sunken" role="img" aria-label="Ageing split">
              {totals.map((t, i) =>
                t ? <span key={BUCKETS[i]} className={TONE[i]} style={{ width: `${(t / Math.max(total, 1)) * 100}%` }} /> : null,
              )}
            </div>
            <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-5">
              {BUCKETS.map((b, i) => (
                <div key={b}>
                  <dt className="flex items-center gap-1.5 text-[12.5px] text-muted">
                    <span className={`size-2 rounded-full ${TONE[i]}`} /> {b}
                  </dt>
                  <dd className="num font-semibold">{formatPaisa(totals[i]!)}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </Item>
        <Item>
          <Panel className="h-full p-5">
            <span className={`mb-3 grid size-11 place-items-center rounded-2xl ${receivable ? "bg-good-soft text-good" : "bg-violet-soft text-violet"}`}>
              <Icon size={21} aria-hidden />
            </span>
            <p className="mb-3 text-sm text-muted">
              Re-age balances{receivable ? " and draft reminders for overdue customers" : ""} for one client.
            </p>
            <RunAgent agent="payables_receivables" clients={clients} clientId={client} label="Run ageing" />
          </Panel>
        </Item>
      </Stagger>

      <Section title={receivable ? "Open customer invoices" : "Open supplier bills"} aside={`${rows.length} open`}>
        <Panel>
          {rows.length === 0 ? (
            <EmptyState icon={Icon} title="Nothing is outstanding" />
          ) : (
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[820px] text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>{receivable ? "Customer" : "Supplier"}</th>
                    <th className={th}>Number</th>
                    <th className={th}>Client</th>
                    <th className={th}>Due</th>
                    <th className={`${th} text-right`}>Outstanding</th>
                    <th className={th}>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.map((r) => (
                    <tr key={r.id}>
                      <td className={`${td} font-medium`}>{r.counterparty}</td>
                      <td className={`${td} font-mono text-[13px]`}>{r.number}</td>
                      <td className={td}>{r.clients?.name}</td>
                      <td className={`${td} num text-muted`}>{formatDate(r.due_date)}</td>
                      <td className={`${td} num text-right font-semibold`}>{formatPaisa(r.outstanding)}</td>
                      <td className={td}>
                        <Badge tone={r.days > 60 ? "bad" : r.days > 0 ? "warn" : "good"}>
                          {r.days > 0 ? `${r.days} days overdue` : r.days === 0 ? "Due today" : `Due in ${-r.days} days`}
                        </Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      </Section>

      {receivable ? (
        <Section title="Reminder drafts" aside="A person approves and sends each one">
          <Panel>
            {reminders.length === 0 ? (
              <p className="px-5 py-5 text-muted">No reminders drafted. Run ageing to draft them for overdue invoices.</p>
            ) : (
              <ul className="divide-y divide-line">
                {reminders.map((d) => (
                  <li key={d.id} className="px-5 py-4">
                    <div className="mb-2 flex flex-wrap items-center gap-2">
                      <p className="flex-1 font-semibold">{d.subject}</p>
                      <Badge tone={d.status === "approved" ? "good" : d.status === "discarded" ? "neutral" : "warn"}>
                        {d.status === "approved" ? "Approved to send" : d.status === "discarded" ? "Discarded" : "Awaiting approval"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted">
                      {d.client} · {d.counterparty} · {d.invoice}
                    </p>
                    <pre className="mt-2 rounded-xl bg-sunken p-3 font-sans text-[13.5px] whitespace-pre-wrap">{d.body}</pre>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Section>
      ) : null}
    </>
  );
}
