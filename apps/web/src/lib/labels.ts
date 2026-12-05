import type { Database } from "@/lib/supabase/database.types";

type Enums = Database["public"]["Enums"];
export type Tone = "neutral" | "good" | "warn" | "bad" | "info";

export const AGENTS: { kind: Exclude<Enums["agent_kind"], "orchestrator">; name: string; stage: number }[] = [
  { kind: "document_intelligence", name: "Document Intelligence", stage: 2 },
  { kind: "bookkeeping", name: "Bookkeeping", stage: 3 },
  { kind: "bank_reconciliation", name: "Bank Reconciliation", stage: 4 },
  { kind: "payables_receivables", name: "Payables and Receivables", stage: 5 },
  { kind: "financial_reporting", name: "Financial Reporting", stage: 6 },
  { kind: "cfo_intelligence", name: "CFO Intelligence", stage: 7 },
  { kind: "tax_preparation", name: "Tax Preparation", stage: 8 },
  { kind: "audit_evidence", name: "Audit Evidence", stage: 8 },
];

export const agentName = (kind: Enums["agent_kind"]): string =>
  AGENTS.find((a) => a.kind === kind)?.name ?? "Orchestrator";

export const servicePlan: Record<Enums["service_plan"], string> = {
  bookkeeping: "Bookkeeping",
  bookkeeping_tax: "Bookkeeping and tax",
  full_finance: "Full finance",
};

export const clientStatus: Record<Enums["client_status"], { label: string; tone: Tone }> = {
  onboarding: { label: "Onboarding", tone: "info" },
  active: { label: "Active", tone: "good" },
  paused: { label: "Paused", tone: "warn" },
  archived: { label: "Archived", tone: "neutral" },
};

export const periodStatus: Record<Enums["period_status"], { label: string; tone: Tone }> = {
  open: { label: "Open", tone: "info" },
  in_review: { label: "In review", tone: "warn" },
  closed: { label: "Closed", tone: "good" },
};

export const approvalStatus: Record<Enums["approval_status"], { label: string; tone: Tone }> = {
  pending: { label: "Pending", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  rejected: { label: "Rejected", tone: "bad" },
};

export const riskLevel: Record<Enums["risk_level"], { label: string; tone: Tone }> = {
  low: { label: "Low risk", tone: "neutral" },
  medium: { label: "Medium risk", tone: "warn" },
  high: { label: "High risk", tone: "bad" },
};

export const memberRole: Record<Enums["client_member_role"], string> = {
  accountant: "Accountant",
  reviewer: "Reviewer",
  client_viewer: "Client contact",
};

export const firmRole: Record<Enums["firm_role"], string> = {
  admin: "Partner (admin)",
  staff: "Staff",
  external: "Client user",
};

export const accountType: Record<Enums["account_type"], string> = {
  asset: "Assets",
  liability: "Liabilities",
  equity: "Equity",
  income: "Income",
  expense: "Expenses",
};

export const subjectType = (value: string): string =>
  ({ journal_draft: "Journal entry", bank_reconciliation: "Bank reconciliation" })[value] ??
  value.replaceAll("_", " ");

const PROVIDERS: Record<string, string> = { claude: "Claude", gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter", sandbox: "Sandbox" };

/** The AI that produced a record, as people read it. */
export const providerLabel = (provider: string | null | undefined): string => (provider ? (PROVIDERS[provider] ?? provider) : "–");
