import { AlertTriangle, ArrowRight, CalendarClock, CheckCircle2, ClipboardCheck, FileCheck2, FileWarning, HandCoins, Receipt, type LucideIcon } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, PageHeader, Panel, Section } from "@/components/ui";
import { daysBetween, formatDate, formatPaisa, formatPeriod, todayInPakistan } from "@/lib/format";
import { periodStatus, riskLevel } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { BulkApprove, MonthStep } from "./controls";

export const metadata: Metadata = { title: "Today" };

const firstOfPreviousMonth = (today: string) => {
  const d = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 1);
  return d.toISOString().slice(0, 10);
};
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

export default async function TodayPage() {
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const today = todayInPakistan();
  const lastMonth = firstOfPreviousMonth(today);

  const [approvalsR, docsR, receivablesR, payablesR, deadlinesR, periodsR, reviewerR, failedR, returnsR] = await Promise.all([
    supabase.from("approvals").select("id, client_id, summary, risk, created_at, clients(name)").eq("status", "pending").order("created_at"),
    supabase.from("documents").select("id, original_filename, status, client_id, clients(name)").in("status", ["needs_review", "failed"]).order("created_at", { ascending: false }).limit(50),
    supabase.from("invoices").select("id, counterparty, number, due_date, total_paisa, paid_paisa, client_id, clients(name)")
      .eq("kind", "receivable").in("status", ["open", "partially_paid"]).is("deleted_at", null).lt("due_date", today),
    supabase.from("invoices").select("id, counterparty, number, due_date, total_paisa, paid_paisa, client_id, clients(name)")
      .eq("kind", "payable").in("status", ["open", "partially_paid"]).is("deleted_at", null).lte("due_date", addDays(today, 7)).order("due_date"),
    supabase.from("compliance_deadlines").select("id, title, due_date, client_id, clients(name)").is("done_at", null).lte("due_date", addDays(today, 30)).order("due_date"),
    supabase.from("reporting_periods").select("id, client_id, status, period_start, clients(name, status)").eq("period_start", lastMonth),
    supabase.from("client_members").select("client_id").eq("user_id", viewer.id).eq("role", "reviewer"),
    supabase.from("agent_tasks").select("id", { count: "exact", head: true }).eq("status", "failed"),
    supabase.from("tax_returns").select("id, status, client_confirmed_at").in("status", ["in_review", "approved"]).is("deleted_at", null),
  ]);
  if (approvalsR.error || receivablesR.error || periodsR.error) throw new Error("Today could not be loaded.");

  const approvals = approvalsR.data;
  const reviewerOf = new Set((reviewerR.data ?? []).map((r) => r.client_id));
  const canReview = (clientId: string) => viewer.isAdmin || reviewerOf.has(clientId);
  const lowRiskIds = approvals.filter((a) => a.risk === "low" && canReview(a.client_id)).map((a) => a.id);
  const byRisk = { high: 0, medium: 0, low: 0 } as Record<"high" | "medium" | "low", number>;
  for (const a of approvals) byRisk[a.risk] += 1;

  const outstanding = (i: { total_paisa: number; paid_paisa: number }) => Number(i.total_paisa) - Number(i.paid_paisa);
  const overdue = receivablesR.data.map((i) => ({ ...i, owed: outstanding(i), late: daysBetween(i.due_date, today) })).sort((a, b) => b.owed - a.owed);
  const overdueTotal = overdue.reduce((s, i) => s + i.owed, 0);
  const bills = (payablesR.data ?? []).map((i) => ({ ...i, owed: outstanding(i) }));
  const billsTotal = bills.reduce((s, i) => s + i.owed, 0);
  const deadlines = deadlinesR.data ?? [];
  const lateDeadlines = deadlines.filter((d) => d.due_date < today).length;
  const docs = docsR.data ?? [];
  const failed = failedR.count ?? 0;
  // Returns waiting on the firm: a review, or filing once the taxpayer has said OK.
  const returnsWaiting = (returnsR.data ?? []).filter((r) => r.status === "in_review" || r.client_confirmed_at !== null).length;

  const periods = periodsR.data.filter((p) => p.clients?.status !== "archived").sort((a, b) => (a.clients?.name ?? "").localeCompare(b.clients?.name ?? ""));
  const blockers = await Promise.all(
    periods.filter((p) => p.status !== "closed").map(async (p) => {
      const { data, error } = await supabase.rpc("period_close_blockers", { p_period_id: p.id });
      return { id: p.id, list: data ?? [], failed: Boolean(error) };
    }),
  );
  // Until the month-end migration is applied the checks cannot run, so no one is offered a close.
  const closeUnavailable = blockers.some((b) => b.failed);
  const blockersOf = new Map(blockers.map((b) => [b.id, b.list]));

  const todo = [
    approvals.length && { icon: ClipboardCheck, text: `${approvals.length} item${approvals.length > 1 ? "s" : ""} to approve`, href: "/approvals", tone: byRisk.high ? "bad" : "warn" },
    docs.length && { icon: FileWarning, text: `${docs.length} document${docs.length > 1 ? "s" : ""} to check`, href: "/documents", tone: "warn" },
    overdue.length && { icon: HandCoins, text: `${formatPaisa(overdueTotal)} overdue from customers`, href: "/receivables", tone: "bad" },
    bills.length && { icon: Receipt, text: `${formatPaisa(billsTotal)} in bills due this week`, href: "/payables", tone: "warn" },
    lateDeadlines
      ? { icon: CalendarClock, text: `${lateDeadlines} deadline${lateDeadlines > 1 ? "s" : ""} overdue`, href: "/compliance?show=overdue", tone: "bad" }
      : deadlines.length && { icon: CalendarClock, text: `${deadlines.length} tax deadline${deadlines.length > 1 ? "s" : ""} in 30 days`, href: "/compliance", tone: "warn" },
    returnsWaiting && { icon: FileCheck2, text: `${returnsWaiting} tax return${returnsWaiting > 1 ? "s" : ""} to review or file`, href: "/returns", tone: "warn" },
    failed && { icon: AlertTriangle, text: `${failed} agent run${failed > 1 ? "s" : ""} failed`, href: "/agents", tone: "bad" },
  ].filter(Boolean) as { icon: LucideIcon; text: string; href: string; tone: "bad" | "warn" }[];

  const first = viewer.full_name.split(/[ ,]/)[0] || "there";
  return (
    <>
      <PageHeader
        title="Today"
        lead={todo.length ? `Hello ${first}. ${todo.length} thing${todo.length > 1 ? "s" : ""} need${todo.length > 1 ? "" : "s"} you, across all your clients.` : `Hello ${first}. Nothing needs you right now.`}
      />

      {todo.length ? (
        <ul className="mb-10 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {todo.map((t) => (
            <li key={t.href}>
              <Link href={t.href} className="card group flex items-center gap-4 p-4 transition-transform hover:-translate-y-0.5">
                <span className={`grid size-11 shrink-0 place-items-center rounded-full ${t.tone === "bad" ? "bg-bad-soft text-bad" : "bg-warn-soft text-warn"}`}>
                  <t.icon size={20} strokeWidth={1.75} aria-hidden />
                </span>
                <span className="num min-w-0 flex-1 font-medium">{t.text}</span>
                <ArrowRight size={18} className="text-faint transition-transform group-hover:translate-x-0.5 rtl:-scale-x-100" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <Panel className="mb-10 flex items-center gap-4 p-5">
          <CheckCircle2 className="text-good" size={28} aria-hidden />
          <p className="font-medium">All clear. New work from the agents will show up here.</p>
        </Panel>
      )}

      <Section
        title="Waiting for your approval"
        aside={approvals.length ? `${byRisk.high} high · ${byRisk.medium} medium · ${byRisk.low} low risk` : undefined}
      >
        <Panel>
          {approvals.length === 0 ? (
            <p className="px-5 py-6 text-muted">Nothing to approve.</p>
          ) : (
            <>
              <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm text-muted">
                  Look at high-risk items one by one. Low-risk items (small, matched, high confidence) can be approved together.
                </p>
                <BulkApprove ids={lowRiskIds} />
              </div>
              <ul className="divide-y divide-line">
                {[...approvals].sort((a, b) => ["high", "medium", "low"].indexOf(a.risk) - ["high", "medium", "low"].indexOf(b.risk)).slice(0, 6).map((a) => (
                  <li key={a.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{a.summary}</p>
                      <p className="text-[13px] text-muted">{a.clients?.name}</p>
                    </div>
                    <Badge tone={riskLevel[a.risk].tone}>{riskLevel[a.risk].label}</Badge>
                  </li>
                ))}
              </ul>
              <Link href="/approvals" className="block border-t border-line px-5 py-3 text-sm font-medium text-accent">
                Open all {approvals.length} in Approvals
              </Link>
            </>
          )}
        </Panel>
      </Section>

      <Section title={`Month-end: ${formatPeriod(lastMonth)}`} aside="Open → In review → Closed">
        <Panel>
          {closeUnavailable ? (
            <p role="status" className="px-5 py-6 text-warn">
              Month-end close needs a database update before it can be used. Ask your administrator to apply the
              month-end migration.
            </p>
          ) : periods.length === 0 ? (
            <p className="px-5 py-6 text-muted">No client has a period for {formatPeriod(lastMonth)} yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {periods.map((p) => {
                const left = blockersOf.get(p.id) ?? [];
                return (
                  <li key={p.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="font-medium">{p.clients?.name}</p>
                        <Badge tone={periodStatus[p.status].tone}>{periodStatus[p.status].label}</Badge>
                      </div>
                      {p.status === "closed" ? null : left.length ? (
                        <ul className="mt-1 text-[13px] text-muted">
                          {left.map((b) => <li key={b.code} className="num">Before closing: {b.label} ({b.item_count})</li>)}
                        </ul>
                      ) : (
                        <p className="mt-1 text-[13px] text-good">Nothing left open. Ready to close.</p>
                      )}
                    </div>
                    <MonthStep periodId={p.id} status={p.status} canReview={canReview(p.client_id)} isPartner={viewer.isAdmin} blocked={left.length > 0} />
                  </li>
                );
              })}
            </ul>
          )}
        </Panel>
      </Section>

      <div className="grid gap-x-6 lg:grid-cols-2">
        <Section title="Customers to chase" aside={overdue.length ? formatPaisa(overdueTotal) : undefined}>
          <Panel>
            {overdue.length === 0 ? <p className="px-5 py-6 text-muted">No overdue invoices.</p> : (
              <ul className="divide-y divide-line">
                {overdue.slice(0, 6).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.counterparty}</p>
                      <p className="num text-[13px] text-muted">{i.clients?.name} · {i.number} · {i.late} days late</p>
                    </div>
                    <span className="num font-semibold text-bad">{formatPaisa(i.owed)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Section>

        <Section title="Bills due in 7 days" aside={bills.length ? formatPaisa(billsTotal) : undefined}>
          <Panel>
            {bills.length === 0 ? <p className="px-5 py-6 text-muted">No bills due this week.</p> : (
              <ul className="divide-y divide-line">
                {bills.slice(0, 6).map((i) => (
                  <li key={i.id} className="flex items-center justify-between gap-4 px-5 py-3">
                    <div className="min-w-0">
                      <p className="truncate font-medium">{i.counterparty}</p>
                      <p className="num text-[13px] text-muted">{i.clients?.name} · due {formatDate(i.due_date)}</p>
                    </div>
                    <span className="num font-semibold">{formatPaisa(i.owed)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Section>

        <Section title="Tax deadlines in 30 days" aside={<Link href="/compliance" className="text-sm font-medium text-accent hover:underline">Open the calendar</Link>}>
          <Panel>
            {deadlines.length === 0 ? <p className="px-5 py-6 text-muted">No deadlines in the next 30 days.</p> : (
              <ul className="divide-y divide-line">
                {deadlines.map((d) => {
                  const days = daysBetween(today, d.due_date);
                  return (
                    <li key={d.id} className="flex items-center justify-between gap-4 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{d.title}</p>
                        <p className="num text-[13px] text-muted">{d.clients?.name} · {formatDate(d.due_date)}</p>
                      </div>
                      <Badge tone={days < 0 ? "bad" : days <= 7 ? "warn" : "neutral"}>{days < 0 ? `${-days} days late` : days === 0 ? "Today" : `In ${days} days`}</Badge>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        </Section>

        <Section title="Documents to check">
          <Panel>
            {docs.length === 0 ? <p className="px-5 py-6 text-muted">Every document was read cleanly.</p> : (
              <ul className="divide-y divide-line">
                {docs.slice(0, 6).map((d) => (
                  <li key={d.id}>
                    <Link href={`/documents/${d.id}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-sunken">
                      <div className="min-w-0">
                        <p className="truncate font-medium">{d.original_filename}</p>
                        <p className="text-[13px] text-muted">{d.clients?.name}</p>
                      </div>
                      <Badge tone={d.status === "failed" ? "bad" : "warn"}>{d.status === "failed" ? "Could not read" : "Needs a look"}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </Section>
      </div>
    </>
  );
}
