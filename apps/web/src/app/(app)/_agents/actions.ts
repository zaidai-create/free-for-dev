"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kickAgents } from "@/lib/agent-kick";
import { getSupabase } from "@/lib/supabase/server";

const AGENTS = [
  "document_intelligence", "bookkeeping", "bank_reconciliation", "payables_receivables",
  "financial_reporting", "cfo_intelligence", "tax_preparation", "audit_evidence", "orchestrator",
] as const;

const schema = z.object({
  client_id: z.uuid({ message: "Choose a client." }),
  agent: z.enum(AGENTS),
  month: z
    .string()
    .regex(/^\d{4}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  question: z.string().trim().max(500).optional(),
  path: z.string().startsWith("/"),
});

export type QueueState = { error: string | null; ok: boolean };

function monthBounds(month: string): { period_start: string; period_end: string } {
  const [y, m] = month.split("-").map(Number) as [number, number];
  const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
  return { period_start: `${month}-01`, period_end: end };
}

/** Queues work for an agent. The database checks the caller may do this for the client. */
export async function queueAgent(_previous: QueueState, formData: FormData): Promise<QueueState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { client_id, agent, month, question, path } = parsed.data;
  if (agent === "cfo_intelligence" && !question) return { ok: false, error: "Type a question first." };

  const supabase = await getSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const input: Record<string, string> = {};
  if (month) Object.assign(input, monthBounds(month));
  if (question) input.question = question;
  const { error } = await supabase.from("agent_tasks").insert({
    client_id,
    agent,
    input,
    created_by: claims?.claims.sub,
  });
  if (error?.code === "42501") return { ok: false, error: "Only the firm's staff on this client can run agents." };
  if (error) return { ok: false, error: "The task could not be queued. Try again." };
  kickAgents();
  revalidatePath(path);
  return { ok: true, error: null };
}

export async function retryTask(formData: FormData): Promise<void> {
  const id = z.uuid().safeParse(formData.get("task_id"));
  if (!id.success) return;
  const supabase = await getSupabase();
  await supabase.rpc("retry_agent_task", { p_task_id: id.data });
  kickAgents();
  revalidatePath("/agents");
}
