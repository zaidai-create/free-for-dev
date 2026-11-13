import {
  BarChart3, BookOpen, Bot, FileText, FolderSearch, Landmark, LineChart, Receipt, Scale, type LucideIcon,
} from "lucide-react";

/** Icon and colour per agent. Shared by server pages and client widgets, so it lives outside
 *  any "use client" module (a server page would only receive a reference to it). */
export const AGENT_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  document_intelligence: { icon: FileText, tone: "bg-accent-soft text-accent" },
  bookkeeping: { icon: BookOpen, tone: "bg-warn-soft text-warn" },
  bank_reconciliation: { icon: Landmark, tone: "bg-info-soft text-info" },
  payables_receivables: { icon: Receipt, tone: "bg-violet-soft text-violet" },
  financial_reporting: { icon: BarChart3, tone: "bg-good-soft text-good" },
  cfo_intelligence: { icon: LineChart, tone: "bg-accent-soft text-accent" },
  tax_preparation: { icon: Scale, tone: "bg-warn-soft text-warn" },
  audit_evidence: { icon: FolderSearch, tone: "bg-bad-soft text-bad" },
  orchestrator: { icon: Bot, tone: "bg-sunken text-muted" },
};
