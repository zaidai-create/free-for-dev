import { ClipboardCheck, Unplug } from "lucide-react";
import Link from "next/link";
import { Badge, EmptyState, Figure, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { formatDate } from "@/lib/format";
import { AGENTS, riskLevel, subjectType } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { z } from "zod";

const overviewSchema = z.object({
  total_clients: z.number(),
  active_clients: z.number(),
  pending_approvals: z.number(),
  unprocessed_documents: z.number(),
  failed_tasks: z.number(),
  open_periods: z.number(),
});

const TASK_COLUMNS = [
  { status: "queued", label: "Queued" },
  { status: "running", label: "Running" },
  { status: "awaiting_review", label: "Awaiting review" },
  { status: "succeeded", label: "Done" },
  { status: "failed", label: "Failed" },
] as const;

export default async function OverviewPage() {
  const viewer = await getViewer();
  const supabase = await getSupabase();

  const [overviewResult, tasksResult, approvalsResult, periodsResult] = await Promise.all([
    supabase.rpc("dashboard_overview"),
    supabase.from("agent_tasks").select("agent, status"),
    supabase
      .from("approvals")
      .select("id, summary, risk, subject_type, created_at, clients(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: true })
      .limit(5),
    supabase.from("reporting_periods").select("status"),
  ]);

  const overview = overviewSchema.safeParse(overviewResult.data);
  if (!overview.success) throw new Error("The overview figures could not be loaded.");
  const figures = overview.data;

  const counts = new Map<string, number>();
  for (const task of tasksResult.data ?? []) {
    const key = `${task.agent}:${task.status}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const periods = { open: 0, in_review: 0, closed: 0 };
  for (const period of periodsResult.data ?? []) periods[period.status] += 1;
  const totalPeriods = periods.open + periods.in_review + periods.closed;
  const pending = approvalsResult.data ?? [];
  const firstName = viewer.full_name.split(/[ ,]/)[0] || "there";

  return (
    <>
      <PageHeader
        title={`Good day, ${firstName}`}
        lead="Where every client stands, and what is waiting for a person."
      />

      <Section title="Needs attention">
        <Panel>
          <dl className="grid grid-cols-2 divide-line max-md:[&>*:nth-child(-n+2)]:border-b max-md:[&>*:nth-child(odd)]:border-r md:grid-cols-4 md:divide-x [&>*]:border-line">
            <Figure
              label="Clients"
              value={String(figures.total_clients)}
              note={`${figures.active_clients} active`}
            />
            <Figure
              label="Pending approvals"
              value={String(figures.pending_approvals)}
              tone={figures.pending_approvals > 0 ? "warn" : undefined}
              note="waiting for a reviewer"
            />
            <Figure
              label="Unprocessed documents"
              value={String(figures.unprocessed_documents)}
              note="uploaded, not yet approved"
            />
            <Figure
              label="Failed workflows"
              value={String(figures.failed_tasks)}
              tone={figures.failed_tasks > 0 ? "bad" : undefined}
              note="need a person to look"
            />
          </dl>
        </Panel>
      </Section>

      <Section title="Revenue, expenses and profit">
        <Panel>
          <EmptyState icon={Unplug} title="No ledger is connected yet">
            Revenue, expenses and profit are read from each client&apos;s approved books, never
            estimated. They appear here once the ledger is linked in Stage 6.
          </EmptyState>
        </Panel>
      </Section>

      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-[3fr_2fr] [&>*]:min-w-0">
        <Section title="Agent workforce" aside="tasks by state">
          <Panel>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="border-b border-line">
                  <tr>
                    <th className={th}>Agent</th>
                    {TASK_COLUMNS.map((column) => (
                      <th key={column.status} className={`${th} text-right`}>
                        {column.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {AGENTS.map((agent) => (
                    <tr key={agent.kind}>
                      <td className={td}>
                        {agent.name}
                        <span className="ml-2 font-mono text-[10px] whitespace-nowrap text-faint">
                          Stage {agent.stage}
                        </span>
                      </td>
                      {TASK_COLUMNS.map((column) => {
                        const n = counts.get(`${agent.kind}:${column.status}`) ?? 0;
                        const tone =
                          n === 0
                            ? "text-faint"
                            : column.status === "failed"
                              ? "text-bad font-medium"
                              : column.status === "awaiting_review"
                                ? "text-warn font-medium"
                                : "text-ink";
                        return (
                          <td key={column.status} className={`${td} num text-right ${tone}`}>
                            {n === 0 ? "–" : n}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>
        </Section>

        <div>
          <Section
            title="Oldest pending approvals"
            aside={
              <Link href="/approvals" className="text-accent hover:underline">
                See all
              </Link>
            }
          >
            <Panel>
              {pending.length === 0 ? (
                <EmptyState icon={ClipboardCheck} title="Nothing is waiting for review">
                  When an agent proposes an entry, it appears here for a reviewer to approve or
                  reject.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {pending.map((item) => (
                    <li key={item.id} className="px-5 py-3">
                      <p className="font-medium">{item.summary}</p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                        <span>{item.clients?.name}</span>
                        <span aria-hidden>·</span>
                        <span>{subjectType(item.subject_type)}</span>
                        <span aria-hidden>·</span>
                        <span className="num">{formatDate(item.created_at)}</span>
                        <Badge tone={riskLevel[item.risk].tone}>{riskLevel[item.risk].label}</Badge>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </Section>

          <Section title="Reporting periods">
            <Panel>
              {totalPeriods === 0 ? (
                <p className="px-5 py-4 text-muted">No reporting periods have been opened yet.</p>
              ) : (
                <dl className="grid grid-cols-3 divide-x divide-line">
                  <Figure label="Open" value={String(periods.open)} />
                  <Figure label="In review" value={String(periods.in_review)} />
                  <Figure label="Closed" value={String(periods.closed)} />
                </dl>
              )}
            </Panel>
          </Section>
        </div>
      </div>
    </>
  );
}
