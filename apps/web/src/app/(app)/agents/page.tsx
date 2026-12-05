import { RotateCcw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { AutoRefresh, RunAgent } from "@/components/agent-controls";
import { AGENT_LOOK } from "@/lib/agent-look";
import { Item, Lift, Stagger } from "@/components/motion";
import { Badge, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { previousMonth, taskStatus, visibleClients } from "@/lib/agent-data";
import { formatDateTime } from "@/lib/format";
import { agentName, AGENTS, providerLabel } from "@/lib/labels";
import { getSupabase } from "@/lib/supabase/server";
import { retryTask } from "../_agents/actions";

export const metadata: Metadata = { title: "Agent Workforce" };

const WHAT: Record<string, string> = {
  document_intelligence: "Reads invoices, bills, receipts and bank statements; scores each field; catches duplicates.",
  bookkeeping: "Turns each document into a balanced draft entry with its reasoning, for a reviewer to approve.",
  bank_reconciliation: "Matches bank lines to invoices and bills, proposes the settlement entries, lists exceptions.",
  payables_receivables: "Ages what is owed both ways, lists overdue accounts and drafts reminders for a person to send.",
  financial_reporting: "Builds P&L, balance sheet, cash flow and KPIs from posted entries only.",
  cfo_intelligence: "Answers management questions from the books, citing the records behind every figure.",
  tax_preparation: "Prepares draft tax workpapers using only CA-approved rules; never files anything.",
  audit_evidence: "Links every posted entry to its document and approval; lists missing or inconsistent evidence.",
};

function duration(start: string | null, end: string | null): string {
  if (!start || !end) return "–";
  const s = (new Date(end).getTime() - new Date(start).getTime()) / 1000;
  return s < 1 ? "<1s" : `${s.toFixed(1)}s`;
}

export default async function AgentsPage() {
  const supabase = await getSupabase();
  const [tasksR, recentR, clients] = await Promise.all([
    supabase.from("agent_tasks").select("agent, status, provider, finished_at"),
    supabase
      .from("agent_tasks")
      .select("id, agent, status, error, created_at, started_at, finished_at, attempts, provider, clients(name)")
      .order("created_at", { ascending: false })
      .limit(30),
    visibleClients(),
  ]);
  const tasks = tasksR.data ?? [];
  const recent = recentR.data ?? [];
  const busy = tasks.some((t) => t.status === "queued" || t.status === "running");
  const providers = new Set(tasks.map((t) => t.provider).filter(Boolean));

  return (
    <>
      <PageHeader
        title="Agent Workforce"
        lead="Eight agents prepare the work; people approve it. Every run is logged step by step."
        action={<AutoRefresh active={busy} />}
      />

      <Stagger className="mb-8 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {AGENTS.map((a, i) => {
          const mine = tasks.filter((t) => t.agent === a.kind);
          const count = (s: string) => mine.filter((t) => t.status === s).length;
          const look = AGENT_LOOK[a.kind]!;
          const last = mine.map((t) => t.finished_at).filter(Boolean).sort().at(-1);
          return (
            <Item key={a.kind}>
              <Lift className="card h-full p-5">
                <div className="flex items-center gap-3">
                  <span className={`grid size-11 place-items-center rounded-2xl ${look.tone}`}>
                    <look.icon size={21} strokeWidth={1.9} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <p className="font-semibold">{a.name}</p>
                    <p className="text-xs text-muted">Agent {i + 1}</p>
                  </div>
                </div>
                <p className="mt-3 text-[13.5px] leading-5 text-muted">{WHAT[a.kind]}</p>
                <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                  {[
                    ["Done", count("succeeded"), "text-good"],
                    ["Review", count("awaiting_review"), "text-warn"],
                    ["Failed", count("failed"), "text-bad"],
                  ].map(([label, n, tone]) => (
                    <div key={label as string} className="rounded-xl bg-sunken py-2">
                      <dd className={`num text-lg font-bold ${Number(n) ? (tone as string) : "text-faint"}`}>{n}</dd>
                      <dt className="text-[11.5px] text-muted">{label}</dt>
                    </div>
                  ))}
                </dl>
                <p className="mt-3 text-xs text-faint">{last ? `Last run ${formatDateTime(last)}` : "Not run yet"}</p>
              </Lift>
            </Item>
          );
        })}
      </Stagger>

      <Section title="Month-end run" aside={(() => { const real = [...providers].find((p) => p && p !== "sandbox"); return real ? `AI: ${providerLabel(real)}` : "AI: Sandbox (no API key set)"; })()}>
        <Panel className="p-5">
          <p className="mb-4 max-w-2xl text-muted">
            Runs Payables and Receivables, Financial Reporting, Tax Preparation and Audit Evidence for one client and
            month. Drafts land in the Approval Center.
          </p>
          <RunAgent agent="orchestrator" clients={clients} clientId="" label="Run month-end" withMonth defaultMonth={previousMonth()} />
        </Panel>
      </Section>

      <Section title="Recent runs">
        <Panel>
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Agent</th>
                  <th className={th}>Client</th>
                  <th className={th}>Status</th>
                  <th className={th}>Queued</th>
                  <th className={th}>Took</th>
                  <th className={th}>AI</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {recent.map((t) => (
                  <tr key={t.id} className="hover:bg-sunken/60">
                    <td className={td}>
                      <Link href={`/agents/${t.id}`} className="font-medium hover:underline">
                        {agentName(t.agent)}
                      </Link>
                      {t.error ? <p className="line-clamp-1 max-w-xs text-xs text-bad">{t.error}</p> : null}
                    </td>
                    <td className={td}>{t.clients?.name}</td>
                    <td className={td}>
                      <Badge tone={taskStatus[t.status]?.tone}>{taskStatus[t.status]?.label}</Badge>
                    </td>
                    <td className={`${td} num whitespace-nowrap text-muted`}>{formatDateTime(t.created_at)}</td>
                    <td className={`${td} num text-muted`}>{duration(t.started_at, t.finished_at)}</td>
                    <td className={`${td} text-muted`}>{providerLabel(t.provider)}</td>
                    <td className={`${td} text-right`}>
                      {t.status === "failed" ? (
                        <form action={retryTask}>
                          <input type="hidden" name="task_id" value={t.id} />
                          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[13px] font-medium text-accent hover:bg-accent-soft">
                            <RotateCcw size={14} aria-hidden /> Retry
                          </button>
                        </form>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </Section>
    </>
  );
}
