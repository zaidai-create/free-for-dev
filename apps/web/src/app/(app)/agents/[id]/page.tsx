import { ArrowLeft, CircleAlert, CircleCheck, Info } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { AutoRefresh } from "@/components/agent-controls";
import { Badge, PageHeader, Panel, Section } from "@/components/ui";
import { taskStatus } from "@/lib/agent-data";
import { formatDateTime } from "@/lib/format";
import { agentName } from "@/lib/labels";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Agent run" };

const LEVEL = {
  info: { icon: Info, tone: "text-accent" },
  warning: { icon: CircleAlert, tone: "text-warn" },
  error: { icon: CircleAlert, tone: "text-bad" },
} as const;

function show(value: unknown): string {
  if (value === null || value === undefined) return "–";
  if (typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export default async function AgentRunPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const supabase = await getSupabase();
  const [taskR, eventsR, childrenR] = await Promise.all([
    supabase.from("agent_tasks").select("*, clients(name), documents(original_filename)").eq("id", id).maybeSingle(),
    supabase.from("agent_events").select("id, level, message, data, created_at").eq("task_id", id).order("id"),
    supabase.from("agent_tasks").select("id, agent, status").eq("parent_task_id", id),
  ]);
  const task = taskR.data;
  if (!task) notFound();
  const events = eventsR.data ?? [];
  const output = (task.output ?? {}) as Record<string, unknown>;

  return (
    <>
      <Link href="/agents" className="mb-3 inline-flex items-center gap-1.5 text-sm text-muted hover:text-ink">
        <ArrowLeft size={15} aria-hidden /> Agent Workforce
      </Link>
      <PageHeader
        title={agentName(task.agent)}
        lead={`${task.clients?.name ?? ""}${task.documents ? ` · ${task.documents.original_filename}` : ""}`}
        action={
          <span className="flex items-center gap-2">
            <AutoRefresh active={task.status === "queued" || task.status === "running"} />
            <Badge tone={taskStatus[task.status]?.tone}>{taskStatus[task.status]?.label}</Badge>
          </span>
        }
      />
      <div className="grid gap-x-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <Section title="What happened">
          <Panel className="p-5">
            {events.length === 0 ? (
              <p className="text-muted">Waiting for the agent worker to pick this up.</p>
            ) : (
              <ol className="relative ml-2 border-l border-line">
                {events.map((e) => {
                  const look = LEVEL[e.level as keyof typeof LEVEL] ?? LEVEL.info;
                  const data = e.data as Record<string, unknown>;
                  return (
                    <li key={e.id} className="mb-5 ml-5">
                      <span className="absolute -left-[9px] grid size-[18px] place-items-center rounded-full bg-surface">
                        <look.icon size={16} className={look.tone} aria-hidden />
                      </span>
                      <p className="font-medium">{e.message}</p>
                      <p className="num text-xs text-faint">{formatDateTime(e.created_at)}</p>
                      {Object.keys(data).length ? (
                        <dl className="mt-1.5 grid gap-x-4 gap-y-0.5 text-[13px] sm:grid-cols-[160px_1fr]">
                          {Object.entries(data).map(([k, v]) => (
                            <div key={k} className="contents">
                              <dt className="text-muted">{k.replaceAll("_", " ")}</dt>
                              <dd className="break-words">{show(v)}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : null}
                    </li>
                  );
                })}
              </ol>
            )}
          </Panel>
        </Section>
        <div>
          <Section title="Result">
            <Panel className="p-5 text-sm">
              {task.error ? <p className="mb-3 rounded-xl bg-bad-soft px-3 py-2 text-bad">{task.error}</p> : null}
              <dl className="grid grid-cols-[130px_1fr] gap-y-1.5">
                <dt className="text-muted">Attempts</dt>
                <dd className="num">{task.attempts}</dd>
                <dt className="text-muted">AI</dt>
                <dd className="capitalize">{task.provider ?? "–"}</dd>
                {Object.entries(output).map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-muted">{k.replaceAll("_", " ")}</dt>
                    <dd className="num break-words">{show(v)}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          </Section>
          {(childrenR.data ?? []).length ? (
            <Section title="Handed on to">
              <Panel>
                <ul className="divide-y divide-line">
                  {(childrenR.data ?? []).map((c) => (
                    <li key={c.id}>
                      <Link href={`/agents/${c.id}`} className="flex items-center gap-2 px-5 py-3 hover:bg-sunken/60">
                        <CircleCheck size={16} className="text-accent" aria-hidden />
                        <span className="flex-1 font-medium">{agentName(c.agent)}</span>
                        <Badge tone={taskStatus[c.status]?.tone}>{taskStatus[c.status]?.label}</Badge>
                      </Link>
                    </li>
                  ))}
                </ul>
              </Panel>
            </Section>
          ) : null}
        </div>
      </div>
    </>
  );
}
