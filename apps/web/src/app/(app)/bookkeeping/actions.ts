"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase/server";

const schema = z.object({
  entry_id: z.uuid(),
  reason: z.string().trim().min(1).max(2000),
});

export type ReverseState = { error: string | null; done: boolean };

export async function reverseEntry(_previous: ReverseState, formData: FormData): Promise<ReverseState> {
  const parsed = schema.safeParse({ entry_id: formData.get("entry_id"), reason: formData.get("reason") ?? "" });
  if (!parsed.success) return { error: "Say why this entry is being reversed.", done: false };

  // The database function is the control: only this client's reviewer or a partner may reverse,
  // only a posted entry, never twice, and never into a closed month. It posts an equal and
  // opposite entry dated today; the original stays on the books, marked reversed.
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("reverse_journal_entry", {
    p_entry_id: parsed.data.entry_id,
    p_reason: parsed.data.reason,
  });
  if (error?.code === "42501") return { error: "Only this client's reviewer or a partner can reverse an entry.", done: false };
  if (error?.code === "22023") {
    return {
      error: "This entry cannot be reversed: it is not posted, it was already reversed, or this month is closed.",
      done: false,
    };
  }
  if (error) return { error: "The entry could not be reversed. Try again.", done: false };

  revalidatePath("/bookkeeping");
  revalidatePath("/ledger");
  return { error: null, done: true };
}
