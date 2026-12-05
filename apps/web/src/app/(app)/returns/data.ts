import "server-only";
import { z } from "zod";
import type { FoundAmount, PaperOnFile } from "@/lib/fbr-papers";
import { CREDIT_SECTIONS, type Credit, type IncomeHeads, NO_HEADS, type ReturnResult, TAXPAYER_KINDS, type TaxYear, TAX_YEARS, computeReturn, headsSchema } from "@/lib/pk-tax";
import type { Tone } from "@/lib/labels";
import type { Database } from "@/lib/supabase/database.types";

export type ReturnRow = Database["public"]["Tables"]["tax_returns"]["Row"];
export type ReturnStatus = Database["public"]["Enums"]["tax_return_status"];

export const RETURN_COLUMNS =
  "id, client_id, tax_year, taxpayer_name, taxpayer_kind, cnic_masked, ntn, salary_paisa, income_heads, bank_profit_paisa, other_income_paisa, credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa, notes, status, submitted_by, approved_by, approved_at, client_confirmed_at, client_confirmed_note, filed_at, filed_on, iris_reference, updated_at, clients(name)";

/**
 * The columns that exist before migration 20261206090000_every_taxpayer has been run on a
 * database. Until then every return is an individual's, with no other income heads.
 */
export const RETURN_COLUMNS_BEFORE_EVERY_TAXPAYER =
  "id, client_id, tax_year, taxpayer_name, cnic_masked, salary_paisa, bank_profit_paisa, other_income_paisa, credits, wealth_opening_paisa, wealth_closing_paisa, personal_expenses_paisa, notes, status, submitted_by, approved_by, approved_at, client_confirmed_at, client_confirmed_note, filed_at, filed_on, iris_reference, updated_at, clients(name)";

export function asIndividualReturn<T extends object>(row: T): T & Pick<ReturnRow, "taxpayer_kind" | "ntn" | "income_heads"> {
  return { ...row, taxpayer_kind: "individual", ntn: null, income_heads: {} };
}

/** PostgREST: a selected column (42703) or a written one (PGRST204) is not in this database yet. */
export const isMissingColumn = (error: { code?: string } | null) => error?.code === "42703" || error?.code === "PGRST204";

const creditSchema = z.object({
  section: z.string().min(1).max(10),
  label: z.string().min(1).max(80),
  per_certificate_paisa: z.number().int().nonnegative(),
  per_iris_paisa: z.number().int().nonnegative().nullable(),
});
export const creditsSchema = z.array(creditSchema).max(30);

/** Reads the stored credits; anything that does not parse is left out and reported. */
export function readCredits(value: unknown): { credits: Credit[]; unreadable: boolean } {
  const parsed = creditsSchema.safeParse(value);
  if (!parsed.success) return { credits: [], unreadable: true };
  return {
    credits: parsed.data.map((c) => ({ section: c.section, label: c.label, perCertificate: c.per_certificate_paisa, perIris: c.per_iris_paisa })),
    unreadable: false,
  };
}

/** Reads the stored income heads. A record that does not parse gives none, and says so. */
export function readHeads(value: unknown): { heads: IncomeHeads; unreadable: boolean } {
  const parsed = headsSchema.safeParse(value ?? {});
  return parsed.success ? { heads: parsed.data, unreadable: false } : { heads: NO_HEADS, unreadable: true };
}

/** The registration number to show: a masked CNIC for a person, the NTN for a firm or company. */
export function registrationOf(row: Pick<ReturnRow, "taxpayer_kind" | "cnic_masked" | "ntn">): string {
  return row.taxpayer_kind === "individual" ? (row.cnic_masked ?? "") : `NTN ${row.ntn ?? ""}`;
}

export function kindLabel(kind: ReturnRow["taxpayer_kind"]): string {
  return TAXPAYER_KINDS.find((k) => k.key === kind)?.label ?? kind;
}

export function isSupportedYear(year: number): year is TaxYear {
  return (TAX_YEARS as number[]).includes(year);
}

/** Works the return out from what is stored. Null when the year's rules are not in Financey yet. */
export function resultFor(
  row: Pick<ReturnRow, "tax_year" | "taxpayer_kind" | "salary_paisa" | "bank_profit_paisa" | "other_income_paisa" | "income_heads" | "credits">,
): ReturnResult | null {
  if (!isSupportedYear(row.tax_year)) return null;
  const { credits } = readCredits(row.credits);
  const { heads, unreadable } = readHeads(row.income_heads);
  const result = computeReturn({
    taxYear: row.tax_year,
    kind: row.taxpayer_kind,
    salary: Number(row.salary_paisa),
    bankProfit: Number(row.bank_profit_paisa),
    otherIncome: Number(row.other_income_paisa),
    heads,
    credits,
  });
  if (unreadable) result.needsCa.unshift("Some saved income figures could not be read. Open the return, check them and save again.");
  return result;
}

export const STATUS: Record<ReturnStatus, { label: string; tone: Tone }> = {
  draft: { label: "Preparing", tone: "neutral" },
  in_review: { label: "In review", tone: "info" },
  approved: { label: "Approved", tone: "warn" },
  filed: { label: "Filed", tone: "good" },
};

/** One plain label for where the return stands, including the taxpayer's confirmation. */
export function stageOf(row: Pick<ReturnRow, "status" | "client_confirmed_at">): { label: string; tone: Tone } {
  if (row.status === "approved") {
    return row.client_confirmed_at ? { label: "Ready to file", tone: "good" } : { label: "Waiting for taxpayer", tone: "warn" };
  }
  return STATUS[row.status];
}

export const FILTERS = [
  { key: "all", label: "All" },
  { key: "draft", label: "Preparing" },
  { key: "in_review", label: "In review" },
  { key: "approved", label: "To file" },
  { key: "filed", label: "Filed" },
] as const;
export type FilterKey = (typeof FILTERS)[number]["key"];

const sectionSchema = z.enum(CREDIT_SECTIONS.map((c) => c.section) as [string, ...string[]]);
const foundSchema = z.object({
  amounts: z
    .array(
      z.discriminatedUnion("field", [
        z.object({ field: z.enum(["salary", "bank_profit", "wealth_opening"]), paisa: z.number().int().positive(), label: z.string().max(200) }),
        z.object({ field: z.literal("credit"), section: sectionSchema, paisa: z.number().int().positive(), label: z.string().max(200) }),
      ]),
    )
    .max(40)
    .catch([]),
  summary: z.string().max(200).catch(""),
});

/** What was read from a paper, checked again: a record that does not parse gives no amounts. */
export function readFound(value: unknown): { amounts: FoundAmount[]; summary: string } {
  const parsed = foundSchema.safeParse(value);
  return parsed.success ? { amounts: parsed.data.amounts as FoundAmount[], summary: parsed.data.summary } : { amounts: [], summary: "" };
}

export function paperFromRow(row: { id: string; file_name: string; status: "read" | "not_read" | "used"; found: unknown }): PaperOnFile {
  return { id: row.id, fileName: row.file_name, status: row.status, amounts: readFound(row.found).amounts };
}
