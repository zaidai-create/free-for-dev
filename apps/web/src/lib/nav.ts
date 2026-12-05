export type NavIcon =
  | "today" | "forecast" | "overview" | "clients" | "agents" | "documents" | "books" | "ledger" | "bank" | "payable"
  | "receivable" | "reports" | "budget" | "cfo" | "tax" | "returns" | "calendar" | "audit" | "approvals" | "activity" | "settings";

export type NavItem = {
  href: string;
  label: string;
  icon: NavIcon;
  badge?: "approvals" | "clients";
  chevron?: boolean;
  /** Set only while a section is not built yet: the stage that delivers it. */
  stage?: number;
  description?: string;
};

export const NAV: { group: string | null; items: NavItem[] }[] = [
  {
    group: null,
    items: [
      { href: "/today", label: "Today", icon: "today" },
      { href: "/", label: "Overview", icon: "overview" },
      { href: "/clients", label: "Clients", icon: "clients", badge: "clients" },
      { href: "/approvals", label: "Approvals", icon: "approvals", badge: "approvals" },
    ],
  },
  {
    group: "Workspace",
    items: [
      { href: "/agents", label: "Agent Workforce", icon: "agents", chevron: true },
      { href: "/documents", label: "Documents", icon: "documents" },
      { href: "/bookkeeping", label: "Bookkeeping", icon: "books" },
      { href: "/ledger", label: "Ledger", icon: "ledger" },
      { href: "/reconciliation", label: "Bank Reconciliation", icon: "bank" },
      { href: "/payables", label: "Accounts Payable", icon: "payable" },
      { href: "/receivables", label: "Accounts Receivable", icon: "receivable" },
    ],
  },
  {
    group: "Insights",
    items: [
      { href: "/reports", label: "Financial Reports", icon: "reports" },
      { href: "/budget", label: "Budget vs Actual", icon: "budget" },
      { href: "/forecast", label: "Cash Forecast", icon: "forecast" },
      { href: "/cfo", label: "CFO Intelligence", icon: "cfo" },
      { href: "/tax", label: "Tax Preparation", icon: "tax" },
      { href: "/returns", label: "Tax Returns", icon: "returns" },
      { href: "/compliance", label: "Compliance Calendar", icon: "calendar" },
      { href: "/audit", label: "Audit Evidence", icon: "audit" },
    ],
  },
  {
    group: "Control",
    items: [
      { href: "/activity", label: "Activity Log", icon: "activity" },
      { href: "/settings", label: "Settings", icon: "settings" },
    ],
  },
];

export const findNavItem = (slug: string): NavItem | undefined =>
  NAV.flatMap((g) => g.items).find((item) => item.href === `/${slug}`);
