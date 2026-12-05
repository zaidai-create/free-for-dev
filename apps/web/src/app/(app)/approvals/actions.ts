"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kickAgents } from "@/lib/agent-kick";
import { getSupabase } from "@/lib/supabase/server";

const schema = z.object({
  approval_id: z.uuid(),
  decision: z.enum(["approved", "rejected"]),
  note: z.string().trim().max(2000),
});

export type DecisionState = { error: string | null };

export async function decideApproval(
  _previous: DecisionState,
  formData: FormData,
): Promise<DecisionState> {
  const parsed = schema.safeParse({
    approval_id: formData.get("approval_id"),
    decision: formData.get("decision"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { error: "That decision could not be read. Try again." };
  const { approval_id, decision, note } = parsed.data;
  if (decision === "rejected" && note === "") {
    return { error: "Say why you are rejecting it, so the accountant knows what to fix." };
  }

  // The database function is the control: it checks the caller is this client's reviewer or
  // a partner, that the item is still pending, and it writes the audit entry.
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("decide_approval", {
    p_approval_id: approval_id,
    p_decision: decision,
    p_note: note === "" ? undefined : note,
  });

  if (error?.code === "42501") return { error: "Only this client's reviewer or a partner can decide this." };
  if (error?.code === "22023") return { error: "Someone has already decided this item." };
  if (error) return { error: "The decision was not saved. Try again." };

  // An approval can queue the next agent's work (posting, matching); start it now.
  kickAgents();
  revalidatePath("/approvals");
  revalidatePath("/");
  return { error: null };
}
