"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kickAgents } from "@/lib/agent-kick";
import { getSupabase } from "@/lib/supabase/server";

export type ActionState = { error: string | null; done?: string };

const periodSchema = z.object({
  period_id: z.uuid(),
  status: z.enum(["open", "in_review", "closed"]),
  note: z.string().trim().max(500),
});

/** Moves a month along open -> in review -> closed. The database decides who may do what. */
export async function setPeriodStatus(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = periodSchema.safeParse({
    period_id: formData.get("period_id"),
    status: formData.get("status"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { error: "That request could not be read. Try again." };
  const { period_id, status, note } = parsed.data;

  const supabase = await getSupabase();
  const { error } = await supabase.rpc("set_period_status", {
    p_period_id: period_id,
    p_status: status,
    p_note: note === "" ? undefined : note,
  });
  if (error?.code === "42501") {
    return { error: status === "closed" ? "Only this client's reviewer or a partner can close the month." : "Only a partner can reopen a closed month." };
  }
  if (error?.code === "P0001") return { error: error.message.replace(/^cannot close yet: /, "Not ready to close: ") };
  if (error?.code === "22023") return { error: status === "open" && note === "" ? "Write why the month is being reopened." : "The month has already moved on. Refresh the page." };
  if (error) return { error: "That did not save. Try again." };

  revalidatePath("/today");
  revalidatePath("/clients");
  return { error: null, done: status === "closed" ? "Month closed." : status === "in_review" ? "Sent for review." : "Month reopened." };
}

const bulkSchema = z.object({ ids: z.array(z.uuid()).min(1).max(100) });

/**
 * Approves only items that are still pending and still marked low risk. Each one goes through the
 * same database function as a single approval, so the permission check and audit entry are the same.
 */
export async function approveLowRisk(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = bulkSchema.safeParse({ ids: formData.getAll("id") });
  if (!parsed.success) return { error: "Nothing to approve." };

  const supabase = await getSupabase();
  const { data: still, error: readError } = await supabase
    .from("approvals")
    .select("id")
    .in("id", parsed.data.ids)
    .eq("status", "pending")
    .eq("risk", "low");
  if (readError) return { error: "The items could not be checked. Try again." };

  let approved = 0;
  let refused = 0;
  for (const { id } of still ?? []) {
    const { error } = await supabase.rpc("decide_approval", {
      p_approval_id: id,
      p_decision: "approved",
      p_note: "Approved together with other low-risk items",
    });
    if (error) refused += 1;
    else approved += 1;
  }

  if (approved > 0) kickAgents();
  revalidatePath("/today");
  revalidatePath("/approvals");
  revalidatePath("/");
  if (approved === 0) return { error: refused ? "None could be approved: you are not the reviewer for these clients." : "These were already decided." };
  return { error: null, done: `${approved} approved${refused ? `, ${refused} left for their reviewer` : ""}.` };
}
