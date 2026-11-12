export type NavItem = {
  href: string;
  label: string;
  icon:
    | "overview" | "clients" | "agents" | "documents" | "books" | "bank" | "payable"
    | "receivable" | "reports" | "cfo" | "tax" | "audit" | "approvals" | "activity" | "settings";
  /** Set while the section is not built yet: the stage that delivers it. */
  stage?: number;
  description?: string;
};

export const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: "Firm",
    items: [
      { href: "/", label: "Overview", icon: "overview" },
      { href: "/clients", label: "Clients", icon: "clients" },
      { href: "/approvals", label: "Approvals", icon: "approvals" },
    ],
  },
  {
    group: "Work",
    items: [
      {
        href: "/agents", label: "Agent Workforce", icon: "agents", stage: 9,
        description: "Live status, queues and retries for all eight agents.",
      },
      {
        href: "/documents", label: "Documents", icon: "documents", stage: 2,
        description: "Upload invoices, bills, receipts and statements, and review what was read from them.",
      },
      {
        href: "/bookkeeping", label: "Bookkeeping", icon: "books", stage: 3,
        description: "Draft journal entries with reasoning and evidence, ready for review.",
      },
      {
        href: "/reconciliation", label: "Bank Reconciliation", icon: "bank", stage: 4,
        description: "Statement lines matched to bills, invoices and ledger entries, with exceptions listed.",
      },
      {
        href: "/payables", label: "Accounts Payable", icon: "payable", stage: 5,
        description: "Supplier bills, due dates and what is overdue.",
      },
      {
        href: "/receivables", label: "Accounts Receivable", icon: "receivable", stage: 5,
        description: "Customer invoices, balances and drafted reminders.",
      },
    ],
  },
  {
    group: "Insight",
    items: [
      {
        href: "/reports", label: "Financial Reports", icon: "reports", stage: 6,
        description: "Profit and loss, balance sheet, cash flow and monthly management accounts.",
      },
      {
        href: "/cfo", label: "CFO Intelligence", icon: "cfo", stage: 7,
        description: "Answers to management questions, each tied to the ledger figures behind it.",
      },
      {
        href: "/tax", label: "Tax Preparation", icon: "tax", stage: 8,
        description: "Draft tax workpapers from rules your Chartered Accountant has approved.",
      },
      {
        href: "/audit", label: "Audit Evidence", icon: "audit", stage: 8,
        description: "Entries linked to their source documents, and what evidence is missing.",
      },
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
