"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase/server";

const schema = z.object({
  rule_id: z.uuid(),
  rate: z
    .string()
    .trim()
    .regex(/^\d{1,3}(\.\d{1,2})?$/, "Enter the rate as a percentage, like 4 or 17.5."),
  source: z.string().trim().min(3, "Say where the rate comes from: the SRO, notification or section."),
});

export type RuleState = { error: string | null };

/** A reviewer or partner approves a tax rule by entering its rate and source. */
export async function approveRule(_previous: RuleState, formData: FormData): Promise<RuleState> {
  const parsed = schema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const basisPoints = Math.round(Number(parsed.data.rate) * 100);
  if (basisPoints > 10000) return { error: "A rate cannot be above 100%." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("approve_tax_rule", {
    p_rule_id: parsed.data.rule_id,
    p_rate_basis_points: basisPoints,
    p_source_note: parsed.data.source,
  });
  if (error?.code === "42501") return { error: "Only a reviewer or partner can approve tax rules." };
  if (error) return { error: error.message };
  revalidatePath("/tax");
  return { error: null };
}
