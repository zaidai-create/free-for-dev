"use client";

import {
  AlertTriangle, ArrowDown, ArrowRight, ArrowUp, BadgeCheck, BarChart3, BookOpen, Bot, Briefcase,
  CheckCircle2, ChevronDown, Clock3, FileCheck2, FileText, FolderSearch,
  Landmark, LineChart, MoreVertical, Receipt, Scale, ShieldCheck, ShoppingCart, Sparkles, UserPlus,
  Users, Zap, type LucideIcon,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { AreaChart, Bars, Donut, Sparkline, type SeriesPoint } from "./charts";
import { CountUp, Item, Lift } from "./motion";

/* ---------- KPI cards ---------------------------------------------------------------- */

const KPI_STYLE = {
  clients: { icon: Users, color: "var(--accent)", soft: "bg-accent-soft text-accent" },
  approvals: { icon: Clock3, color: "var(--violet)", soft: "bg-violet-soft text-violet" },
  documents: { icon: FileText, color: "var(--good)", soft: "bg-good-soft text-good" },
  failed: { icon: AlertTriangle, color: "var(--bad)", soft: "bg-bad-soft text-bad" },
} as const;

export function KpiCard({
  kind,
  title,
  value,
  delta,
  direction,
  trend,
  href,
}: {
  kind: keyof typeof KPI_STYLE;
  title: string;
  value: number;
  delta: string;
  direction: "up" | "down" | "flat";
  trend: number[];
  href: string;
}) {
  const style = KPI_STYLE[kind];
  const Icon = style.icon;
  const Arrow = direction === "down" ? ArrowDown : ArrowUp;
  const deltaTone = kind === "failed" ? (direction === "down" ? "text-good" : "text-bad") : "text-good";
  return (
    <Item>
      <Lift className="card relative h-full overflow-hidden p-5">
        <Link href={href} className="absolute inset-0 z-10" aria-label={`Open ${title}`} />
        <div className="flex items-center gap-3">
          <span className={`grid size-11 place-items-center rounded-2xl ${style.soft}`}>
            <Icon size={21} strokeWidth={1.9} aria-hidden />
          </span>
          <p className="flex-1 text-[15px] font-semibold">{title}</p>
          <span className="grid size-8 place-items-center rounded-full bg-surface text-ink shadow-card">
            <ArrowRight size={16} strokeWidth={2} aria-hidden />
          </span>
        </div>
        <div className="mt-3 flex items-end gap-2">
          <div className="min-w-0 shrink-0">
            <CountUp value={value} className="num block text-[40px] leading-[48px] font-bold tracking-tight" />
            <p className={`mt-1 flex items-center gap-1 text-[13px] font-medium ${direction === "flat" ? "text-muted" : deltaTone}`}>
              {direction === "flat" ? null : <Arrow size={14} strokeWidth={2.2} aria-hidden />}
              {delta}
            </p>
          </div>
          <div className="-mr-2 -mb-1 min-w-0 flex-1">
            <Sparkline values={trend} color={style.color} label={`${title} trend`} />
          </div>
        </div>
      </Lift>
    </Item>
  );
}

/* ---------- Revenue ------------------------------------------------------------------ */

const RANGES = [3, 6, 12] as const;

function RangePicker({ range }: { range: number }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex h-10 items-center gap-2 rounded-xl border border-line bg-surface px-3.5 text-sm font-medium"
      >
        Last {range} Months
        <ChevronDown size={16} aria-hidden />
      </button>
      {open ? (
        <ul className="card absolute right-0 z-30 mt-2 w-40 overflow-hidden bg-surface p-1.5">
          {RANGES.map((r) => (
            <li key={r}>
              <button
                type="button"
                onClick={() => {
                  setOpen(false);
                  router.push(`/?range=${r}`, { scroll: false });
                }}
                className={`w-full rounded-lg px-3 py-2 text-left text-sm ${r === range ? "bg-accent-soft font-medium text-accent" : "hover:bg-sunken"}`}
              >
                Last {r} Months
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function RevenueCard({
  range,
  headline,
  headlineLabel,
  change,
  points,
  collection,
  billed,
  hasLedger,
}: {
  range: number;
  headline: number;
  headlineLabel: string;
  change: number | null;
  points: SeriesPoint[];
  collection: number | null;
  billed: string;
  hasLedger: boolean;
}) {
  return (
    <Item className="h-full">
      <div className="card grid h-full gap-4 p-5 md:grid-cols-[1fr_200px] md:p-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <span className="grid size-9 place-items-center rounded-xl bg-accent-soft text-accent">
              <BarChart3 size={19} strokeWidth={2} aria-hidden />
            </span>
            <h2 className="flex-1 text-[18px] font-semibold tracking-tight">Revenue Overview</h2>
            <RangePicker range={range} />
          </div>
          {hasLedger ? (
            <>
              <div className="mt-4 flex flex-wrap items-center gap-3">
                <CountUp value={headline} format="rupees" className="num text-[34px] leading-10 font-bold tracking-tight" />
                {change !== null ? (
                  <span
                    className={`num inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold ${change >= 0 ? "bg-good-soft text-good" : "bg-bad-soft text-bad"}`}
                  >
                    {change >= 0 ? <ArrowUp size={13} aria-hidden /> : <ArrowDown size={13} aria-hidden />}
                    {change >= 0 ? "+" : ""}
                    {change.toFixed(1)}%
                  </span>
                ) : null}
              </div>
              <p className="text-sm text-muted">{headlineLabel}</p>
              <div className="mt-1">
                <AreaChart points={points} ariaLabel="Revenue by month from approved entries" />
              </div>
            </>
          ) : (
            <p className="mt-8 max-w-md text-muted">
              No approved entries yet. Revenue appears here as soon as a reviewer approves the first sales invoice; it is
              never estimated.
            </p>
          )}
        </div>
        <div className="flex flex-col items-center justify-center border-line md:border-l md:pl-4">
          {collection !== null ? (
            <>
              <div className="relative grid place-items-center">
                <Donut value={collection} label={`Collection rate ${Math.round(collection * 100)} percent`} />
                <CountUp
                  value={collection * 100}
                  format="percent"
                  className="num absolute text-[30px] font-bold tracking-tight"
                />
              </div>
              <p className="mt-2 font-semibold">Collection Rate</p>
              <p className="text-center text-[13px] text-muted">of {billed} billed</p>
            </>
          ) : (
            <p className="text-center text-sm text-muted">No customer invoices yet.</p>
          )}
        </div>
      </div>
    </Item>
  );
}

/* ---------- Quick actions ------------------------------------------------------------ */

export function QuickActions({ canAddClient }: { canAddClient: boolean }) {
  const actions: { href: string; label: string; icon: LucideIcon; tone: string }[] = [
    canAddClient
      ? { href: "/clients/new", label: "Add Client", icon: UserPlus, tone: "text-blue-300" }
      : { href: "/documents", label: "Upload Document", icon: FileText, tone: "text-blue-300" },
    { href: "/approvals", label: "Approve Items", icon: CheckCircle2, tone: "text-sky-300" },
    { href: "/reports", label: "View Reports", icon: BarChart3, tone: "text-violet-300" },
    { href: "/audit", label: "Run Audit", icon: ShieldCheck, tone: "text-blue-300" },
  ];
  return (
    <Item className="h-full">
      <div className="navy-panel relative h-full overflow-hidden rounded-[22px] p-5 text-white shadow-float">
        <div className="mb-4 flex items-center gap-2">
          <Zap size={18} className="fill-orange text-orange" aria-hidden />
          <h2 className="flex-1 text-[17px] font-semibold">Quick Actions</h2>
          <Link href="/agents" className="flex items-center gap-1 text-[13px] text-white/75 hover:text-white">
            View all <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
        <div className="grid grid-cols-2 gap-3">
          {actions.map((a, i) => (
            <motion.div key={a.href} whileHover={{ y: -3 }} whileTap={{ scale: 0.97 }}>
              <Link
                href={a.href}
                className="flex h-[92px] flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/6 text-[14px] font-medium backdrop-blur transition-colors hover:bg-white/12"
              >
                <motion.span
                  initial={{ scale: 0, rotate: -20 }}
                  animate={{ scale: 1, rotate: 0 }}
                  transition={{ delay: 0.4 + i * 0.08, type: "spring", stiffness: 260, damping: 16 }}
                >
                  <a.icon size={26} strokeWidth={1.8} className={a.tone} aria-hidden />
                </motion.span>
                {a.label}
              </Link>
            </motion.div>
          ))}
        </div>
      </div>
    </Item>
  );
}

/* ---------- Agent workforce ---------------------------------------------------------- */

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

export type WorkforceRow = {
  kind: string;
  name: string;
  number: number;
  counts: { queued: number; running: number; awaiting_review: number; succeeded: number; failed: number };
};

const COLS = [
  ["queued", "Queued"],
  ["running", "Running"],
  ["awaiting_review", "Awaiting Review"],
  ["succeeded", "Done"],
  ["failed", "Failed"],
] as const;

export function WorkforceCard({
  rows,
  worker,
  runsToday,
}: {
  rows: WorkforceRow[];
  worker: { ok: boolean; text: string };
  runsToday: number;
}) {
  return (
    <Item className="h-full">
      <div className="card flex h-full flex-col p-5 md:p-6">
        <div className="mb-3 flex items-center gap-3">
          <Briefcase size={22} strokeWidth={1.9} aria-hidden />
          <h2 className="flex-1 text-[18px] font-semibold tracking-tight">Agent Workforce</h2>
          <Link href="/agents" className="flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
            View Details <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
        <div className="relative -mx-2 overflow-x-auto">
          <table className="w-full min-w-[560px] text-[14px]">
            <thead>
              <tr className="text-muted">
                <th className="px-2 py-2 text-left font-medium">Agent</th>
                {COLS.map(([key, label]) => (
                  <th key={key} className="px-2 py-2 text-center text-[13px] leading-4 font-medium">
                    {label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((row, i) => {
                const look = AGENT_LOOK[row.kind] ?? AGENT_LOOK.orchestrator!;
                return (
                  <motion.tr
                    key={row.kind}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: 0.3 + i * 0.05 }}
                  >
                    <td className="px-2 py-2.5">
                      <span className="flex items-center gap-2.5">
                        <span className={`grid size-7 shrink-0 place-items-center rounded-lg ${look.tone}`}>
                          <look.icon size={15} strokeWidth={2} aria-hidden />
                        </span>
                        <span className="font-medium whitespace-nowrap">{row.name}</span>
                        <span className="rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-medium whitespace-nowrap text-accent">
                          Agent {row.number}
                        </span>
                      </span>
                    </td>
                    {COLS.map(([key]) => {
                      const n = row.counts[key];
                      const tone =
                        n === 0 ? "text-faint" : key === "failed" ? "text-bad" : key === "awaiting_review" ? "text-warn" : "text-ink";
                      return (
                        <td key={key} className={`num px-2 py-2.5 text-center text-[15px] font-semibold ${tone}`}>
                          {n === 0 ? "–" : n}
                        </td>
                      );
                    })}
                  </motion.tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <div className="mt-auto flex flex-wrap items-center gap-3 pt-4">
          <span className="inline-flex items-center gap-2 rounded-full bg-sunken px-3 py-1.5 text-[13px] font-medium">
            <span className="relative flex size-2.5">
              {worker.ok ? <span className="absolute inline-flex size-full animate-ping rounded-full bg-good opacity-60" /> : null}
              <span className={`relative inline-flex size-2.5 rounded-full ${worker.ok ? "bg-good" : "bg-warn"}`} />
            </span>
            {worker.text}
          </span>
          <span className="ml-auto inline-flex items-center gap-1.5 text-[13px] text-muted">
            <BarChart3 size={14} className="text-good" aria-hidden />
            <span className="num">{runsToday}</span> agent runs today
          </span>
        </div>
      </div>
    </Item>
  );
}

/* ---------- Latest approvals --------------------------------------------------------- */

export type ApprovalRow = { id: string; summary: string; client: string; ago: string; risk: string; subject: string };

const RISK = {
  low: "bg-good-soft text-good",
  medium: "bg-warn-soft text-warn",
  high: "bg-bad-soft text-bad",
} as const;

const SUBJECT_LOOK: Record<string, { icon: LucideIcon; tone: string }> = {
  journal_draft: { icon: ShoppingCart, tone: "bg-violet-soft text-violet" },
  bank_match: { icon: Landmark, tone: "bg-warn-soft text-warn" },
  reminder: { icon: Zap, tone: "bg-good-soft text-good" },
  tax_workpaper: { icon: Scale, tone: "bg-accent-soft text-accent" },
  document_review: { icon: FileCheck2, tone: "bg-bad-soft text-bad" },
};

export function ApprovalsCard({ rows }: { rows: ApprovalRow[] }) {
  return (
    <Item className="h-full">
      <div className="card h-full p-5 md:p-6">
        <div className="mb-3 flex items-center gap-3">
          <span className="grid size-9 place-items-center rounded-full bg-violet-soft text-violet">
            <BadgeCheck size={19} strokeWidth={2} aria-hidden />
          </span>
          <h2 className="flex-1 text-[18px] font-semibold tracking-tight">Latest Approvals</h2>
          <Link href="/approvals" className="flex items-center gap-1 text-[13px] font-medium text-accent hover:underline">
            View all <ArrowRight size={14} aria-hidden />
          </Link>
        </div>
        {rows.length === 0 ? (
          <p className="py-6 text-muted">Nothing is waiting for a decision.</p>
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((r, i) => {
              const look = SUBJECT_LOOK[r.subject] ?? SUBJECT_LOOK.journal_draft!;
              return (
                <motion.li
                  key={r.id}
                  className="flex items-center gap-3 py-3"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.35 + i * 0.07 }}
                >
                  <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${look.tone}`}>
                    <look.icon size={18} strokeWidth={2} aria-hidden />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14.5px] font-semibold">{r.summary}</p>
                    <p className="truncate text-[12.5px] text-muted">
                      {r.client} · {r.ago}
                    </p>
                  </div>
                  <span className={`shrink-0 rounded-full px-2.5 py-1 text-[12px] font-semibold capitalize ${RISK[r.risk as keyof typeof RISK] ?? RISK.medium}`}>
                    {r.risk} risk
                  </span>
                  <Link
                    href="/approvals"
                    aria-label={`Review: ${r.summary}`}
                    className="grid size-8 shrink-0 place-items-center rounded-lg text-muted hover:bg-sunken"
                  >
                    <MoreVertical size={17} aria-hidden />
                  </Link>
                </motion.li>
              );
            })}
          </ul>
        )}
      </div>
    </Item>
  );
}

/* ---------- Reporting periods -------------------------------------------------------- */

export function PeriodsCard({
  open,
  review,
  closed,
  bars,
}: {
  open: number;
  review: number;
  closed: number;
  bars: number[];
}) {
  const tiles = [
    { label: "Open", value: open, active: true },
    { label: "In Review", value: review, active: false },
    { label: "Closed", value: closed, active: false },
  ];
  return (
    <Item className="h-full">
      <div className="card h-full p-5 md:p-6">
        <div className="mb-3 flex items-center gap-2">
          <BarChart3 size={20} className="text-accent" aria-hidden />
          <h2 className="text-[18px] font-semibold tracking-tight">Reporting Periods</h2>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          {tiles.map((t) => (
            <div
              key={t.label}
              className={`w-24 rounded-2xl border px-3 py-2 text-center ${t.active ? "border-accent/30 bg-accent-soft text-accent" : "border-line bg-surface"}`}
            >
              <p className="text-[12.5px] font-medium">{t.label}</p>
              <CountUp value={t.value} className="num block text-[26px] leading-8 font-bold" />
            </div>
          ))}
          <div className="ml-auto">
            <Bars values={bars} label="Documents processed per month" />
          </div>
        </div>
      </div>
    </Item>
  );
}

/* ---------- Status banner and hero art ---------------------------------------------- */

export function StatusBanner({ tone, text, href }: { tone: "good" | "warn"; text: string; href: string }) {
  return (
    <Item>
      <div className="card flex items-center gap-3 px-5 py-3.5">
        <motion.span
          animate={{ rotate: [0, 18, 0, -12, 0], scale: [1, 1.15, 1] }}
          transition={{ duration: 2.4, repeat: Infinity, repeatDelay: 4 }}
          className={tone === "good" ? "text-accent" : "text-warn"}
        >
          <Sparkles size={20} aria-hidden />
        </motion.span>
        <p className="flex-1 text-[14.5px] font-medium">{text}</p>
        <Link href={href} className="inline-flex items-center gap-1 rounded-full bg-accent-soft px-3 py-1.5 text-[13px] font-medium text-accent">
          View Details <ArrowRight size={14} aria-hidden />
        </Link>
      </div>
    </Item>
  );
}

/** Decorative: flowing blue ribbons and a glass tower behind the greeting. */
export function HeroArt() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute -top-28 right-0 -z-10 hidden h-[360px] w-[760px] overflow-hidden [mask-image:linear-gradient(to_bottom,black_55%,transparent)] md:block"
    >
      <svg viewBox="0 0 760 460" className="h-full w-full">
        <defs>
          <linearGradient id="ribbon" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--accent-2)" stopOpacity="0" />
            <stop offset="45%" stopColor="var(--accent-2)" stopOpacity="0.55" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id="tower" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0%" stopColor="#bcd3ff" stopOpacity="0.9" />
            <stop offset="55%" stopColor="#3b6fe0" stopOpacity="0.85" />
            <stop offset="100%" stopColor="#0f2a7a" stopOpacity="0.95" />
          </linearGradient>
          <linearGradient id="fade" x1="0" x2="1">
            <stop offset="0%" stopColor="white" stopOpacity="0" />
            <stop offset="40%" stopColor="white" stopOpacity="1" />
          </linearGradient>
          <mask id="fade-mask">
            <rect width="760" height="460" fill="url(#fade)" />
          </mask>
        </defs>
        <g mask="url(#fade-mask)">
          <g opacity="0.9">
            <polygon points="470,40 640,0 760,40 760,330 470,330" fill="url(#tower)" />
            {Array.from({ length: 14 }).map((_, i) => (
              <line key={`h${i}`} x1="470" x2="760" y1={50 + i * 20} y2={46 + i * 20} stroke="white" strokeOpacity="0.18" />
            ))}
            {Array.from({ length: 8 }).map((_, i) => (
              <line key={`v${i}`} x1={490 + i * 34} x2={490 + i * 34} y1={30 - i * 3} y2="330" stroke="white" strokeOpacity="0.14" />
            ))}
          </g>
          <motion.path
            d="M120 360 C 300 250, 420 420, 600 230 S 760 120, 800 140"
            fill="none"
            stroke="url(#ribbon)"
            strokeWidth="70"
            strokeLinecap="round"
            opacity="0.55"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 2, ease: [0.22, 1, 0.36, 1] }}
          />
          <motion.path
            d="M60 420 C 280 300, 460 470, 640 300 S 760 230, 820 250"
            fill="none"
            stroke="url(#ribbon)"
            strokeWidth="28"
            strokeLinecap="round"
            opacity="0.6"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 2.4, delay: 0.2, ease: [0.22, 1, 0.36, 1] }}
          />
        </g>
      </svg>
    </div>
  );
}

