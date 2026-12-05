"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { rupeesToPaisa, todayInPakistan } from "@/lib/format";
import { CREDIT_SECTIONS, type IncomeHeads, TAX_YEARS, TAXPAYER_KINDS, type TaxpayerKind, headsSchema, maskCnic } from "@/lib/pk-tax";
import { getSupabase } from "@/lib/supabase/server";
import { isMissingColumn } from "./data";

const EVERY_TAXPAYER_UPDATE =
  "Firms, companies and income other than salary and bank profit need a database update first: a partner runs supabase/migrations/20261206090000_every_taxpayer.sql once in the Supabase SQL Editor.";

/** True when any head other than salary and bank profit has an amount or a capital gain. */
function hasOtherHeads(heads: IncomeHeads): boolean {
  return heads.capitalGains.length > 0 || Object.entries(heads).some(([key, value]) => key !== "minimumTaxPercent" && typeof value === "number" && value > 0);
}

export type ActionState = { error: string | null; done?: string };

const kinds = TAXPAYER_KINDS.map((k) => k.key) as [TaxpayerKind, ...TaxpayerKind[]];

const newSchema = z.object({
  client_id: z.uuid(),
  taxpayer_name: z.string().trim().min(2, "Write the taxpayer's name.").max(120),
  kind: z.enum(kinds),
  cnic: z.string().trim(),
  ntn: z.string().trim(),
  tax_year: z.coerce.number().int().refine((y) => (TAX_YEARS as number[]).includes(y), "That tax year is not supported yet."),
});

/**
 * Starts a draft. The full CNIC is only used here to make the masked form; it is not stored,
 * logged or sent anywhere.
 */
export async function createReturn(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = newSchema.safeParse({
    client_id: formData.get("client_id"),
    taxpayer_name: formData.get("taxpayer_name"),
    kind: formData.get("kind") ?? "individual",
    cnic: formData.get("cnic") ?? "",
    ntn: formData.get("ntn") ?? "",
    tax_year: formData.get("tax_year"),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  const { kind } = parsed.data;
  let registration: { cnic_masked: string } | { ntn: string };
  if (kind === "individual") {
    const cnicMasked = maskCnic(parsed.data.cnic);
    if (!cnicMasked) return { error: "The CNIC must have 13 digits, like 35202-1234567-1." };
    registration = { cnic_masked: cnicMasked };
  } else {
    const digits = parsed.data.ntn.replace(/\D/g, "");
    if (digits.length !== 8) return { error: "The NTN must have 8 digits, like 1234567-8." };
    registration = { ntn: `${digits.slice(0, 7)}-${digits.slice(7)}` };
  }

  const supabase = await getSupabase();
  const { data, error } = await supabase
    .from("tax_returns")
    // An individual's return leaves the kind to the database default, so it can still be started
    // on a database where the every-taxpayer migration has not been run yet.
    .insert({ client_id: parsed.data.client_id, tax_year: parsed.data.tax_year, taxpayer_name: parsed.data.taxpayer_name, ...(kind === "individual" ? {} : { taxpayer_kind: kind }), ...registration })
    .select("id")
    .single();
  if (error?.code === "42501") return { error: "You are not on this client's team, so you cannot add returns for it." };
  if (isMissingColumn(error)) return { error: EVERY_TAXPAYER_UPDATE };
  if (error || !data) return { error: "The return could not be started. Try again." };
  revalidatePath("/returns");
  redirect(`/returns/${data.id}`);
}

const amount = (label: string, optional = false) =>
  z.string().trim().transform((value, ctx) => {
    if (value === "") {
      if (optional) return null;
      return 0;
    }
    const paisa = rupeesToPaisa(value);
    if (paisa === null) {
      ctx.addIssue({ code: "custom", message: `${label}: write whole rupees, like 250,000.` });
      return z.NEVER;
    }
    return paisa;
  });

const sections = CREDIT_SECTIONS.map((c) => c.section) as [string, ...string[]];

const figuresSchema = z.object({
  id: z.uuid(),
  salary: amount("Salary"),
  bank_profit: amount("Bank profit"),
  other_income: amount("Other income"),
  wealth_opening: amount("Net assets at the start", true),
  wealth_closing: amount("Net assets at the end", true),
  personal_expenses: amount("Personal expenses", true),
  notes: z.string().trim().max(2000),
  credits: z
    .array(z.object({ section: z.enum(sections), certificate: amount("Tax deducted"), iris: amount("Tax in IRIS", true) }))
    .max(30),
});

/** The income heads' money fields, as named in the form (h_<key>) and the stored object. */
const HEAD_FIELDS = [
  ["businessProfit", "Business profit"], ["turnover", "Turnover"], ["rentGross", "Rent received"], ["rentExpenses", "Expenses on the property"],
  ["pension", "Pension"], ["otherSources", "Other sources"], ["foreignIncome", "Foreign income"], ["foreignTaxPaid", "Tax paid abroad"],
  ["dividendStandard", "Dividends"], ["dividendNoTaxCompany", "Dividends at 25%"], ["dividendIpp", "Dividends from IPPs"],
  ["otherProfitOnDebt", "Other profit on debt"], ["exportItPseb", "IT exports"], ["exportServices", "Services exported"],
  ["zakat", "Zakat"], ["donations", "Donations"], ["pensionFund", "Pension fund"],
] as const;

/** Reads the income heads from the form; the first problem is returned as a message. */
function readHeadsForm(formData: FormData): { heads: unknown } | { error: string } {
  const out: Record<string, unknown> = {};
  for (const [key, label] of HEAD_FIELDS) {
    const raw = String(formData.get(`h_${key}`) ?? "").trim();
    if (raw === "") continue;
    const paisa = rupeesToPaisa(raw);
    if (paisa === null) return { error: `${label}: write whole rupees, like 250,000.` };
    out[key] = paisa;
  }
  const minimum = formData.get("h_minimumTaxPercent");
  if (minimum) out.minimumTaxPercent = Number(minimum);
  const companyKind = formData.get("h_companyKind");
  if (companyKind) out.companyKind = String(companyKind);
  out.professionalFirm = formData.get("h_professionalFirm") === "on";
  out.onActiveTaxpayersList = formData.get("h_notOnAtl") !== "on";

  const assets = formData.getAll("cg_asset").map(String);
  const acquired = formData.getAll("cg_acquired").map(String);
  const disposed = formData.getAll("cg_disposed").map(String);
  const gains = formData.getAll("cg_gain").map(String);
  const capitalGains = [];
  for (const [i, asset] of assets.entries()) {
    const gainText = (gains[i] ?? "").trim();
    if (gainText === "" && !acquired[i] && !disposed[i]) continue;
    const gain = rupeesToPaisa(gainText || "0");
    if (gain === null) return { error: `Capital gain ${i + 1}: write whole rupees, like 250,000.` };
    if (!acquired[i] || !disposed[i]) return { error: `Capital gain ${i + 1}: enter the date bought and the date sold.` };
    capitalGains.push({ asset, acquiredOn: acquired[i], disposedOn: disposed[i], gain });
  }
  out.capitalGains = capitalGains;
  return { heads: out };
}

export async function saveFigures(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const headsForm = readHeadsForm(formData);
  if ("error" in headsForm) return { error: headsForm.error };
  const heads = headsSchema.safeParse(headsForm.heads);
  if (!heads.success) return { error: "Some income figures could not be read. Check them and try again." };
  const creditSections = formData.getAll("credit_section").map(String);
  const creditCert = formData.getAll("credit_certificate").map(String);
  const creditIris = formData.getAll("credit_iris").map(String);
  const parsed = figuresSchema.safeParse({
    id: formData.get("id"),
    salary: formData.get("salary") ?? "",
    bank_profit: formData.get("bank_profit") ?? "",
    other_income: formData.get("other_income") ?? "",
    wealth_opening: formData.get("wealth_opening") ?? "",
    wealth_closing: formData.get("wealth_closing") ?? "",
    personal_expenses: formData.get("personal_expenses") ?? "",
    notes: formData.get("notes") ?? "",
    credits: creditSections
      .map((section, i) => ({ section, certificate: creditCert[i] ?? "", iris: creditIris[i] ?? "" }))
      .filter((c) => c.certificate !== "" || c.iris !== ""),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the figures and try again." };
  const f = parsed.data;

  const supabase = await getSupabase();
  const base = {
      salary_paisa: f.salary ?? 0,
      bank_profit_paisa: f.bank_profit ?? 0,
      other_income_paisa: f.other_income ?? 0,
      wealth_opening_paisa: f.wealth_opening,
      wealth_closing_paisa: f.wealth_closing,
      personal_expenses_paisa: f.personal_expenses,
      notes: f.notes === "" ? null : f.notes,
      credits: f.credits.map((c) => ({
        section: c.section,
        label: CREDIT_SECTIONS.find((s) => s.section === c.section)?.label ?? c.section,
        per_certificate_paisa: c.certificate ?? 0,
        per_iris_paisa: c.iris,
      })),
  };
  let { data, error } = await supabase.from("tax_returns").update({ ...base, income_heads: heads.data }).eq("id", f.id).select("id");
  if (isMissingColumn(error)) {
    // The database has no income_heads yet: save the rest if no other head was filled in.
    if (hasOtherHeads(heads.data)) return { error: EVERY_TAXPAYER_UPDATE };
    ({ data, error } = await supabase.from("tax_returns").update(base).eq("id", f.id).select("id"));
  }
  if (error || !data) return { error: "The figures did not save. Try again." };
  if (data.length === 0) return { error: "This return is no longer a draft, so its figures are locked." };
  revalidatePath(`/returns/${f.id}`);
  revalidatePath("/returns");
  return { error: null, done: "Saved. The tax is worked out again." };
}

const moveSchema = z.object({ id: z.uuid(), status: z.enum(["draft", "in_review", "approved"]), note: z.string().trim().max(500) });

export async function moveReturn(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = moveSchema.safeParse({ id: formData.get("id"), status: formData.get("status"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: "That request could not be read. Try again." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("set_return_status", {
    p_return_id: parsed.data.id,
    p_status: parsed.data.status,
    p_note: parsed.data.note === "" ? undefined : parsed.data.note,
  });
  if (error?.code === "42501") {
    return { error: error.message.startsWith("someone else") ? "Someone else must approve a return you sent for review." : "Only this client's reviewer or a partner can do that." };
  }
  if (error?.code === "22023") {
    return { error: error.message.startsWith("enter the income") ? "Enter the income before sending it for review." : "The return has already moved on. Refresh the page." };
  }
  if (error) return { error: "That did not save. Try again." };
  revalidatePath(`/returns/${parsed.data.id}`);
  revalidatePath("/returns");
  revalidatePath("/today");
  const done = { draft: "Sent back for changes.", in_review: "Sent for review.", approved: "Approved. Now ask the taxpayer to confirm." } as const;
  return { error: null, done: done[parsed.data.status] };
}

const confirmSchema = z.object({ id: z.uuid(), note: z.string().trim().max(500) });

export async function confirmReturn(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = confirmSchema.safeParse({ id: formData.get("id"), note: formData.get("note") ?? "" });
  if (!parsed.success) return { error: "That request could not be read. Try again." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("confirm_tax_return", {
    p_return_id: parsed.data.id,
    p_note: parsed.data.note === "" ? undefined : parsed.data.note,
  });
  if (error?.code === "22023" && error.message.startsWith("say how")) return { error: "Write how the taxpayer confirmed, for example \"OK on WhatsApp, 04/12/2026\"." };
  if (error?.code === "22023") return { error: "The return has already moved on. Refresh the page." };
  if (error) return { error: "That did not save. Try again." };
  revalidatePath(`/returns/${parsed.data.id}`);
  revalidatePath("/returns");
  return { error: null, done: "Confirmed. The return is ready to file." };
}

const filedSchema = z.object({
  id: z.uuid(),
  reference: z.string().trim().toUpperCase().regex(/^[A-Z0-9/-]{4,40}$/, "Copy the reference exactly as IRIS shows it after submitting."),
  filed_on: z.iso.date("Pick the date it was filed."),
});

export async function markFiled(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = filedSchema.safeParse({ id: formData.get("id"), reference: formData.get("reference") ?? "", filed_on: formData.get("filed_on") ?? "" });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form and try again." };
  if (parsed.data.filed_on > todayInPakistan()) return { error: "The filing date cannot be in the future." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("mark_return_filed", {
    p_return_id: parsed.data.id,
    p_reference: parsed.data.reference,
    p_filed_on: parsed.data.filed_on,
  });
  if (error?.code === "22023") {
    if (error.message.startsWith("the taxpayer")) return { error: "The taxpayer has not confirmed the figures yet." };
    if (error.message.startsWith("the filing date")) return { error: "The filing date must be between the approval date and today." };
    return { error: "The return has already moved on. Refresh the page." };
  }
  if (error) return { error: "That did not save. Try again." };
  revalidatePath(`/returns/${parsed.data.id}`);
  revalidatePath("/returns");
  revalidatePath("/today");
  return { error: null, done: "Marked as filed." };
}

export async function discardReturn(_previous: ActionState, formData: FormData): Promise<ActionState> {
  const id = z.uuid().safeParse(formData.get("id"));
  if (!id.success) return { error: "That request could not be read. Try again." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("discard_tax_return", { p_return_id: id.data });
  if (error) return { error: "Only a draft can be discarded." };
  revalidatePath("/returns");
  redirect("/returns");
}
