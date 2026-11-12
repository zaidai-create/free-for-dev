"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { rupeesToPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

const optionalText = z
  .string()
  .trim()
  .max(120)
  .transform((value) => (value === "" ? null : value));

const schema = z.object({
  name: z.string().trim().min(2, "Enter the client's name.").max(120),
  legal_name: optionalText,
  business_type: optionalText,
  ntn: optionalText,
  strn: optionalText,
  service_plan: z.enum(["bookkeeping", "bookkeeping_tax", "full_finance"]),
  fiscal_year_start_month: z.coerce.number().int().min(1).max(12),
  materiality_rupees: z.string(),
});

export type NewClientState = { error: string | null; fields: Record<string, string> };

export async function createClient(
  _previous: NewClientState,
  formData: FormData,
): Promise<NewClientState> {
  const fields = Object.fromEntries(
    [...formData.entries()].filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );
  const fail = (error: string): NewClientState => ({ error, fields });

  const parsed = schema.safeParse(fields);
  if (!parsed.success) return fail(parsed.error.issues[0]?.message ?? "Check the form.");
  const { materiality_rupees, ...client } = parsed.data;
  const materiality = rupeesToPaisa(materiality_rupees === "" ? "0" : materiality_rupees);
  if (materiality === null) return fail("Enter the review amount in whole rupees, like 250000.");

  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("clients")
    .insert({ ...client, materiality_threshold_paisa: materiality })
    .select("id")
    .single();

  if (error?.code === "23505") return fail("A client with this name already exists.");
  if (error?.code === "42501") return fail("Only a partner can add clients.");
  if (error || !data) return fail("The client could not be saved. Try again.");
  redirect(`/clients/${data.id}`);
}
