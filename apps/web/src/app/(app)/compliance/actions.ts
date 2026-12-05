"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { todayInPakistan } from "@/lib/format";
import { DEADLINE_RULES, type DeadlineRuleCode, standardDeadlines } from "@/lib/pk-deadlines";
import { getSupabase } from "@/lib/supabase/server";

export type CalendarState = { error: string | null; message: string | null };

const NEEDS_UPDATE = "The calendar needs a database update first. A partner runs it once (see README: database updates).";
const NOT_TEAM = "Only this client's team at the firm can change its deadlines.";

function refresh() {
  revalidatePath("/compliance");
  revalidatePath("/today");
  revalidatePath("/tax");
}

const ruleCodes = DEADLINE_RULES.map((r) => r.code) as [DeadlineRuleCode, ...DeadlineRuleCode[]];
const standardSchema = z.object({
  client_id: z.uuid(),
  months: z.coerce.number().int().refine((n) => [3, 6, 12].includes(n)),
  codes: z.array(z.enum(ruleCodes)).min(1),
});

export async function addStandardDeadlines(_previous: CalendarState, formData: FormData): Promise<CalendarState> {
  const parsed = standardSchema.safeParse({
    client_id: formData.get("client_id"),
    months: formData.get("months"),
    codes: formData.getAll("codes"),
  });
  if (!parsed.success) return { error: "Tick at least one kind of deadline.", message: null };
  const { client_id, months, codes } = parsed.data;
  const items = standardDeadlines(todayInPakistan(), months, codes);
  if (items.length === 0) return { error: null, message: `None of these fall in the next ${months} months.` };

  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("add_compliance_deadlines", { p_client_id: client_id, p_items: items });
  if (error?.code === "PGRST202") return { error: NEEDS_UPDATE, message: null };
  if (error?.code === "42501") return { error: NOT_TEAM, message: null };
  if (error) return { error: "The deadlines could not be added. Try again.", message: null };
  refresh();
  const added = Number(data);
  return {
    error: null,
    message:
      added === 0
        ? "All of these were already on the calendar."
        : `Added ${added} deadline${added > 1 ? "s" : ""}${added < items.length ? `; ${items.length - added} were already there` : ""}.`,
  };
}

const oneSchema = z.object({
  client_id: z.uuid(),
  title: z.string().trim().min(1).max(200),
  due_date: z.iso.date(),
  note: z.string().trim().max(1000),
});

export async function addDeadline(_previous: CalendarState, formData: FormData): Promise<CalendarState> {
  const parsed = oneSchema.safeParse({
    client_id: formData.get("client_id"),
    title: formData.get("title"),
    due_date: formData.get("due_date"),
    note: formData.get("note") ?? "",
  });
  if (!parsed.success) return { error: "Give the deadline a name and a date.", message: null };
  const { client_id, title, due_date, note } = parsed.data;
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("add_compliance_deadlines", {
    p_client_id: client_id,
    p_items: [{ title, due_date, ...(note ? { note } : {}) }],
  });
  if (error?.code === "PGRST202") return { error: NEEDS_UPDATE, message: null };
  if (error?.code === "42501") return { error: NOT_TEAM, message: null };
  if (error) return { error: "The deadline could not be added. Try again.", message: null };
  refresh();
  return { error: null, message: `Added "${title}".` };
}

const doneSchema = z.object({
  id: z.uuid(),
  done: z.enum(["true", "false"]),
  note: z.string().trim().max(1000),
});

export async function setDeadlineDone(_previous: CalendarState, formData: FormData): Promise<CalendarState> {
  const parsed = doneSchema.safeParse({ id: formData.get("id"), done: formData.get("done"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: "That change could not be read. Try again.", message: null };
  const { id, done, note } = parsed.data;
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("set_compliance_deadline_done", {
    p_id: id,
    p_done: done === "true",
    ...(note ? { p_note: note } : {}),
  });
  if (error?.code === "PGRST202") return { error: NEEDS_UPDATE, message: null };
  if (error?.code === "42501") return { error: NOT_TEAM, message: null };
  if (error) return { error: "The deadline could not be changed. Try again.", message: null };
  refresh();
  return { error: null, message: done === "true" ? "Marked done." : "Open again." };
}
