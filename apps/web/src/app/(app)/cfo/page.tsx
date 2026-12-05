import { BookMarked, LineChart } from "lucide-react";
import { providerLabel } from "@/lib/labels";
import type { Metadata } from "next";
import { AutoRefresh, ClientPicker, RunAgent } from "@/components/agent-controls";
import { Item, Stagger } from "@/components/motion";
import { EmptyState, PageHeader, Panel, Section } from "@/components/ui";
import { pickClient, visibleClients } from "@/lib/agent-data";
import { formatDateTime } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "CFO Intelligence" };

const EXAMPLES = [
  "How much profit did we make this month?",
  "Which customers have overdue payments?",
  "How much cash might we need next month?",
  "Which customers bring the most revenue?",
  "What are our biggest expenses?",
];

type Answer = { question: string; answer: string; figures: string[]; references: { type: string; label: string }[]; note: string };

export default async function CfoPage({ searchParams }: { searchParams: Promise<{ client?: string }> }) {
  const { client: wanted } = await searchParams;
  const clients = await visibleClients();
  const client = pickClient(clients, wanted, true);
  const supabase = await getSupabase();
  const [answersR, busyR] = await Promise.all([
    supabase.from("agent_outputs").select("id, body, created_at, provider").eq("client_id", client).eq("kind", "cfo_answer").order("created_at", { ascending: false }).limit(20),
    supabase.from("agent_tasks").select("id, input").eq("client_id", client).eq("agent", "cfo_intelligence").in("status", ["queued", "running"]),
  ]);
  const pending = busyR.data ?? [];

  return (
    <>
      <PageHeader
        title="CFO Intelligence"
        lead="Ask about the business in plain words. Every answer is worked out from the books and lists its sources."
        action={
          <div className="flex flex-wrap items-center gap-3">
            <AutoRefresh active={pending.length > 0} every={1500} />
            <ClientPicker clients={clients} value={client} all={false} />
          </div>
        }
      />
      <Panel className="mb-6 p-5">
        <RunAgent agent="cfo_intelligence" clients={clients} clientId={client} label="Ask" question />
        <p className="mt-3 text-[13px] text-muted">Try: {EXAMPLES.join(" · ")}</p>
      </Panel>
      {pending.map((p) => (
        <Panel key={p.id} className="mb-4 animate-pulse p-5">
          <p className="font-semibold">{(p.input as { question?: string }).question}</p>
          <p className="mt-1 text-sm text-muted">Working it out from the books…</p>
        </Panel>
      ))}
      <Section title="Answers">
        {(answersR.data ?? []).length === 0 ? (
          <Panel>
            <EmptyState icon={LineChart} title="No questions asked yet" />
          </Panel>
        ) : (
          <Stagger className="flex flex-col gap-4">
            {(answersR.data ?? []).map((a) => {
              const b = a.body as Answer;
              return (
                <Item key={a.id}>
                  <Panel className="p-5">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <p className="flex-1 text-[17px] font-semibold">{b.question}</p>
                      <p className="text-xs text-muted">
                        {formatDateTime(a.created_at)} · {providerLabel(a.provider)}
                      </p>
                    </div>
                    <p className="mt-2 leading-7">{b.answer}</p>
                    {b.references?.length ? (
                      <div className="mt-3 flex flex-wrap gap-2">
                        {b.references.map((r) => (
                          <span key={r.label} className="inline-flex items-center gap-1.5 rounded-full bg-sunken px-3 py-1 text-[12.5px]">
                            <BookMarked size={13} className="text-accent" aria-hidden /> {r.label}
                          </span>
                        ))}
                      </div>
                    ) : null}
                    <p className="mt-3 text-[12.5px] text-muted">{b.note}</p>
                  </Panel>
                </Item>
              );
            })}
          </Stagger>
        )}
      </Section>
    </>
  );
}
