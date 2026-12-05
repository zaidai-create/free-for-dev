"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { rupeesToPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export type BudgetState = { error: string | null; message: string | null };

const schema = z.object({
  client_id: z.uuid(),
  month: z.string().regex(/^\d{4}-(0[1-9]|1[0-2])-01$/),
  months: z.coerce.number().int().min(1).max(12),
});

export async function saveBudget(_previous: BudgetState, formData: FormData): Promise<BudgetState> {
  const parsed = schema.safeParse({ client_id: formData.get("client_id"), month: formData.get("month"), months: formData.get("months") });
  if (!parsed.success) return { error: "That budget could not be read. Try again.", message: null };

  // One field per account, named amount:<account id>. A blank field leaves that account as it is;
  // 0 removes its budget for these months.
  const lines: { account_id: string; amount_paisa: number }[] = [];
  for (const [key, value] of formData.entries()) {
    if (!key.startsWith("amount:") || typeof value !== "string" || value.trim() === "") continue;
    const id = z.uuid().safeParse(key.slice(7));
    const paisa = rupeesToPaisa(value);
    if (!id.success || paisa === null) return { error: `"${value}" is not an amount in whole rupees.`, message: null };
    lines.push({ account_id: id.data, amount_paisa: paisa });
  }
  if (lines.length === 0) return { error: "Enter at least one amount.", message: null };

  const { client_id, month, months } = parsed.data;
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("set_budget", { p_client_id: client_id, p_month: month, p_months: months, p_lines: lines });
  if (error?.code === "PGRST202") {
    return { error: "Budgets need a database update first. A partner runs it once (see README: database updates).", message: null };
  }
  if (error?.code === "42501") return { error: "Only this client's team at the firm can set its budget.", message: null };
  if (error?.code === "22023") return { error: "Only income and expense accounts take a budget, in whole rupees.", message: null };
  if (error) return { error: "The budget could not be saved. Try again.", message: null };
  revalidatePath("/budget");
  const changed = Number(data);
  return {
    error: null,
    message: changed === 0 ? "Nothing changed: these amounts were already set." : `Saved for ${months} month${months > 1 ? "s" : ""}.`,
  };
}
