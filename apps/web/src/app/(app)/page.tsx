import { z } from "zod";
import {
  ApprovalsCard,
  HeroArt,
  KpiCard,
  PeriodsCard,
  QuickActions,
  RevenueCard,
  StatusBanner,
  WorkforceCard,
  type ApprovalRow,
  type WorkforceRow,
} from "@/components/dashboard";
import { Item, Stagger } from "@/components/motion";
import { formatPaisa } from "@/lib/format";
import { AGENTS } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

const overviewSchema = z.object({
  total_clients: z.number(),
  active_clients: z.number(),
  pending_approvals: z.number(),
  unprocessed_documents: z.number(),
  failed_tasks: z.number(),
  open_periods: z.number(),
});

const ZONE = "Asia/Karachi";
const dayKey = (d: Date | string) =>
  new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(typeof d === "string" ? new Date(d) : d);
const monthKey = (d: Date | string) => dayKey(d).slice(0, 7);
const monthShort = new Intl.DateTimeFormat("en-GB", { month: "short", timeZone: "UTC" });
const monthLong = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });

function lastMonths(n: number, today: Date): string[] {
  const [y, m] = monthKey(today).split("-").map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => {
    const d = new Date(Date.UTC(y, m - 1 - (n - 1 - i), 1));
    return d.toISOString().slice(0, 7);
  });
}

function countBy(rows: { created_at: string }[], months: string[]): number[] {
  const counts = new Map(months.map((m) => [m, 0]));
  for (const r of rows) {
    const k = monthKey(r.created_at);
    if (counts.has(k)) counts.set(k, (counts.get(k) ?? 0) + 1);
  }
  return months.map((m) => counts.get(m) ?? 0);
}

function ago(iso: string, now: Date): string {
  const minutes = Math.max(1, Math.round((now.getTime() - new Date(iso).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export default async function OverviewPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rawRange } = await searchParams;
  const range = [3, 6, 12].includes(Number(rawRange)) ? Number(rawRange) : 6;
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const now = new Date();
  const months = lastMonths(Math.max(range, 8), now);
  const since = `${months[0]}-01`;
  const chartMonths = months.slice(-range);
  const today = dayKey(now);
  const thisMonth = monthKey(now);

  const [overviewR, clientsR, docsR, approvalsR, tasksR, ledgerR, draftsR, invoicesR, periodsR, latestR] = await Promise.all([
    supabase.rpc("dashboard_overview"),
    supabase.from("clients").select("created_at, status"),
    supabase.from("documents").select("created_at, status").gte("created_at", since),
    supabase.from("approvals").select("created_at, status").gte("created_at", since),
    supabase.from("agent_tasks").select("agent, status, created_at, finished_at").gte("created_at", since),
    supabase.rpc("ledger_monthly", { p_from: `${chartMonths[0]}-01` }),
    supabase
      .from("journal_lines")
      .select("debit_paisa, credit_paisa, accounts!inner(type), journal_entries!inner(status, entry_date)")
      .eq("journal_entries.status", "draft")
      .gte("journal_entries.entry_date", `${thisMonth}-01`)
      .eq("accounts.type", "income"),
    supabase.from("invoices").select("total_paisa, paid_paisa, issue_date").eq("kind", "receivable").gte("issue_date", `${chartMonths[0]}-01`),
    supabase.from("reporting_periods").select("status"),
    supabase
      .from("approvals")
      .select("id, summary, risk, subject_type, created_at, clients(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(3),
  ]);

  const overview = overviewSchema.safeParse(overviewR.data);
  if (!overview.success) throw new Error("The overview figures could not be loaded.");
  const f = overview.data;

  // KPI trends by month (the last 8 months), and what changed most recently.
  const trendMonths = months.slice(-8);
  const clients = clientsR.data ?? [];
  const clientTrend = trendMonths.map((m) => clients.filter((c) => monthKey(c.created_at) <= m).length);
  const newClients = clients.filter((c) => monthKey(c.created_at) === thisMonth).length;
  const docs = docsR.data ?? [];
  const docsToday = docs.filter((d) => dayKey(d.created_at) === today).length;
  const approvals = approvalsR.data ?? [];
  const newApprovals = approvals.filter((a) => a.status === "pending" && dayKey(a.created_at) === today).length;
  const tasks = tasksR.data ?? [];
  const failed = tasks.filter((t) => t.status === "failed");
  const failedTrend = countBy(failed, trendMonths);
  const failedThisMonth = failed.filter((t) => monthKey(t.created_at) === thisMonth).length;

  // Revenue: posted income by month; money still awaiting approval shown separately.
  const ledger = (ledgerR.data ?? []) as { month: string; account_type: string; debit_paisa: number; credit_paisa: number }[];
  const income = new Map<string, number>();
  for (const r of ledger) {
    if (r.account_type !== "income") continue;
    const k = r.month.slice(0, 7);
    income.set(k, (income.get(k) ?? 0) + Number(r.credit_paisa) - Number(r.debit_paisa));
  }
  const pendingIncome = (draftsR.data ?? []).reduce((sum, l) => sum + Number(l.credit_paisa) - Number(l.debit_paisa), 0);
  const points = chartMonths.map((m) => {
    const label = monthShort.format(new Date(`${m}-01T00:00:00Z`));
    const isCurrent = m === thisMonth;
    return {
      label,
      value: income.get(m) ?? 0,
      pending: isCurrent ? pendingIncome : 0,
      note: isCurrent && pendingIncome ? `${label} incl. awaiting approval` : `${label} ${m.slice(0, 4)}`,
    };
  });
  const lastFull = chartMonths.at(-2) ?? thisMonth;
  const beforeFull = chartMonths.at(-3);
  const headline = income.get(lastFull) ?? 0;
  const previous = beforeFull ? (income.get(beforeFull) ?? 0) : 0;
  const change = previous ? ((headline - previous) / previous) * 100 : null;

  const invoices = invoicesR.data ?? [];
  const billed = invoices.reduce((s, i) => s + i.total_paisa, 0);
  const collected = invoices.reduce((s, i) => s + i.paid_paisa, 0);

  const rows: WorkforceRow[] = AGENTS.map((a, i) => {
    const mine = tasks.filter((t) => t.agent === a.kind);
    const c = (s: string) => mine.filter((t) => t.status === s).length;
    return {
      kind: a.kind,
      name: a.name,
      number: i + 1,
      counts: { queued: c("queued"), running: c("running"), awaiting_review: c("awaiting_review"), succeeded: c("succeeded"), failed: c("failed") },
    };
  });
  const lastRun = tasks.map((t) => t.finished_at).filter((x): x is string => !!x).sort().at(-1);
  const minutesSince = lastRun ? (now.getTime() - new Date(lastRun).getTime()) / 60000 : Infinity;
  const queued = tasks.filter((t) => t.status === "queued").length;
  const worker =
    queued > 0 && minutesSince > 10
      ? { ok: false, text: `${queued} tasks waiting for the agent worker` }
      : { ok: true, text: lastRun ? `Agents ready · last run ${ago(lastRun, now)}` : "Agents ready" };
  const runsToday = tasks.filter((t) => t.finished_at && dayKey(t.finished_at) === today).length;

  const periods = { open: 0, in_review: 0, closed: 0 };
  for (const p of periodsR.data ?? []) periods[p.status] += 1;

  const latest: ApprovalRow[] = (latestR.data ?? []).map((a) => ({
    id: a.id,
    summary: a.summary,
    client: a.clients?.name ?? "",
    ago: ago(a.created_at, now),
    risk: a.risk,
    subject: a.subject_type,
  }));

  const firstName = viewer.full_name.split(/[ ,]/)[0] || "there";
  const banner =
    f.failed_tasks > 0
      ? { tone: "warn" as const, text: `${f.failed_tasks} workflow${f.failed_tasks === 1 ? "" : "s"} need a person to look.`, href: "/agents" }
      : f.pending_approvals > 0
        ? { tone: "good" as const, text: `Your financial operations are running smoothly. ${f.pending_approvals} items are ready for review.`, href: "/approvals" }
        : { tone: "good" as const, text: "Your financial operations are running smoothly. Nothing is waiting.", href: "/agents" };

  return (
    <div className="relative">
      <HeroArt />
      <Stagger className="flex flex-col gap-5">
        <Item>
          <header className="pt-2 pb-3">
            <h1 className="text-[36px] leading-[44px] font-bold tracking-tight md:text-[46px] md:leading-[54px]">
              Good day, {firstName} <span className="wave-hand">👋</span>
            </h1>
            <p className="mt-1 text-[17px] text-muted">Here&apos;s what&apos;s happening with your finance operations today.</p>
          </header>
        </Item>

        <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4 [&>*]:min-w-0">
          <KpiCard kind="clients" title="Clients" value={f.total_clients} href="/clients"
            delta={`+${newClients} this month`} direction={newClients > 0 ? "up" : "flat"} trend={clientTrend} />
          <KpiCard kind="approvals" title="Pending Approvals" value={f.pending_approvals} href="/approvals"
            delta={`+${newApprovals} new today`} direction={newApprovals > 0 ? "up" : "flat"} trend={countBy(approvals, trendMonths)} />
          <KpiCard kind="documents" title="Unprocessed Documents" value={f.unprocessed_documents} href="/documents"
            delta={`+${docsToday} today`} direction={docsToday > 0 ? "up" : "flat"} trend={countBy(docs, trendMonths)} />
          <KpiCard kind="failed" title="Failed Workflows" value={f.failed_tasks} href="/agents"
            delta={failedThisMonth ? `${failedThisMonth} this month` : "none this month"}
            direction={failedThisMonth ? "up" : "down"} trend={failedTrend} />
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
          <RevenueCard
            range={range}
            headline={headline}
            headlineLabel={`Total revenue, ${monthLong.format(new Date(`${lastFull}-01T00:00:00Z`))} (approved entries)`}
            change={change}
            points={points}
            collection={billed ? collected / billed : null}
            billed={formatPaisa(billed)}
            hasLedger={income.size > 0}
          />
          <QuickActions canAddClient={viewer.isAdmin} />
        </div>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
          <WorkforceCard rows={rows} worker={worker} runsToday={runsToday} />
          <div className="flex min-w-0 flex-col gap-5">
            <ApprovalsCard rows={latest} />
            <PeriodsCard open={periods.open} review={periods.in_review} closed={periods.closed} bars={countBy(docs, trendMonths)} />
          </div>
        </div>

        <StatusBanner {...banner} />
      </Stagger>
    </div>
  );
}
