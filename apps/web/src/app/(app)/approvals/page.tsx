import { ClipboardCheck } from "lucide-react";
import type { Metadata } from "next";
import { Badge, EmptyState, PageHeader, Panel, Section } from "@/components/ui";
import { formatDateTime, formatPercent } from "@/lib/format";
import { agentName, approvalStatus, riskLevel, subjectType } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { BulkApprove } from "../today/controls";
import { DecisionForm } from "./decision-form";

export const metadata: Metadata = { title: "Approvals" };

const COLUMNS =
  "id, client_id, summary, risk, status, subject_type, created_at, decided_at, decided_by, decision_note, clients(name), agent_tasks(agent, confidence)";

export default async function ApprovalsPage() {
  const viewer = await getViewer();
  const supabase = await getSupabase();

  const [pendingResult, decidedResult, reviewerResult, peopleResult] = await Promise.all([
    supabase.from("approvals").select(COLUMNS).eq("status", "pending").order("created_at"),
    supabase
      .from("approvals")
      .select(COLUMNS)
      .neq("status", "pending")
      .order("decided_at", { ascending: false })
      .limit(20),
    supabase.from("client_members").select("client_id").eq("user_id", viewer.id).eq("role", "reviewer"),
    supabase.from("profiles").select("id, full_name"),
  ]);
  if (pendingResult.error || decidedResult.error) throw new Error("Approvals could not be loaded.");

  const RANK = { high: 0, medium: 1, low: 2 } as const;
  // Riskiest first, so the items that need a careful look are not buried under routine ones.
  const pending = [...pendingResult.data].sort((a, b) => RANK[a.risk] - RANK[b.risk]);
  const decided = decidedResult.data;
  const reviewerOf = new Set((reviewerResult.data ?? []).map((row) => row.client_id));
  const names = new Map((peopleResult.data ?? []).map((p) => [p.id, p.full_name]));
  // Shown or hidden here for convenience only; the database function enforces it.
  const canDecide = (clientId: string) => viewer.isAdmin || reviewerOf.has(clientId);

  return (
    <>
      <PageHeader
        title="Approvals"
        lead="Nothing an agent proposes reaches the books until a reviewer approves it here."
      />

      <Section
        title="Waiting for a decision"
        aside={
          <div className="flex flex-wrap items-center gap-3">
            <span>{pending.length} pending</span>
            <BulkApprove ids={pending.filter((p) => p.risk === "low" && canDecide(p.client_id)).map((p) => p.id)} />
          </div>
        }
      >
        <Panel>
          {pending.length === 0 ? (
            <EmptyState icon={ClipboardCheck} title="Nothing is waiting for review">
              New proposals from the agents will appear here.
            </EmptyState>
          ) : (
            <ul className="divide-y divide-line">
              {pending.map((item) => (
                <li
                  key={item.id}
                  className="flex flex-col gap-4 px-5 py-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="font-medium">{item.summary}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-muted">
                      <span className="font-medium text-ink">{item.clients?.name}</span>
                      <span aria-hidden>·</span>
                      <span>{subjectType(item.subject_type)}</span>
                      {item.agent_tasks ? (
                        <>
                          <span aria-hidden>·</span>
                          <span>
                            {agentName(item.agent_tasks.agent)} agent
                            {item.agent_tasks.confidence !== null ? (
                              <span className="num">
                                , {formatPercent(item.agent_tasks.confidence)} confident
                              </span>
                            ) : null}
                          </span>
                        </>
                      ) : null}
                      <span aria-hidden>·</span>
                      <span className="num">{formatDateTime(item.created_at)}</span>
                      <Badge tone={riskLevel[item.risk].tone}>{riskLevel[item.risk].label}</Badge>
                    </div>
                  </div>
                  {canDecide(item.client_id) ? (
                    <DecisionForm approvalId={item.id} summary={item.summary} />
                  ) : (
                    <p className="shrink-0 text-[13px] text-muted">Waiting for the reviewer</p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </Section>

      <Section title="Recently decided">
        <Panel>
          {decided.length === 0 ? (
            <p className="px-5 py-4 text-muted">No decisions have been recorded yet.</p>
          ) : (
            <ul className="divide-y divide-line">
              {decided.map((item) => (
                <li key={item.id} className="flex flex-col gap-2 px-5 py-3.5 sm:flex-row sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-medium">{item.summary}</p>
                    <p className="mt-1 text-[13px] text-muted">
                      {item.clients?.name}
                      {item.decided_by ? ` · ${names.get(item.decided_by) ?? "Firm staff"}` : ""}
                      {item.decided_at ? (
                        <span className="num"> · {formatDateTime(item.decided_at)}</span>
                      ) : null}
                    </p>
                    {item.decision_note ? (
                      <p className="mt-1.5 border-l-2 border-line-strong pl-3 text-sm text-muted">
                        {item.decision_note}
                      </p>
                    ) : null}
                  </div>
                  <div className="shrink-0">
                    <Badge tone={approvalStatus[item.status].tone}>
                      {approvalStatus[item.status].label}
                    </Badge>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </Section>
    </>
  );
}
