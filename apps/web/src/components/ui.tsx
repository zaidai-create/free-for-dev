import type { LucideIcon } from "lucide-react";
import type { Tone } from "@/lib/labels";

const toneClass: Record<Tone, string> = {
  neutral: "bg-sunken text-muted",
  good: "bg-good-soft text-good",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
};

export function Badge({ tone = "neutral", children }: { tone?: Tone; children: React.ReactNode }) {
  return (
    <span
      className={`inline-flex h-6 items-center rounded-full px-2.5 text-xs font-medium whitespace-nowrap ${toneClass[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  lead,
  action,
}: {
  title: string;
  lead?: string;
  action?: React.ReactNode;
}) {
  return (
    <header className="ledger-rule mb-8 flex flex-wrap items-end justify-between gap-4 pb-5">
      <div className="min-w-0">
        <h1 className="text-[26px] leading-8 font-semibold tracking-tight">{title}</h1>
        {lead ? <p className="mt-1 max-w-2xl text-muted">{lead}</p> : null}
      </div>
      {action}
    </header>
  );
}

export function Section({
  title,
  aside,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="mb-10">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 className="text-[13px] font-semibold tracking-wide text-muted uppercase">{title}</h2>
        {aside ? <div className="text-sm text-muted">{aside}</div> : null}
      </div>
      {children}
    </section>
  );
}

export function Panel({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div className={`relative overflow-hidden rounded-card border border-line bg-surface ${className}`}>
      {children}
    </div>
  );
}

export function Figure({
  label,
  value,
  note,
  tone,
}: {
  label: string;
  value: string;
  note?: string;
  tone?: "bad" | "warn";
}) {
  const valueTone = tone === "bad" ? "text-bad" : tone === "warn" ? "text-warn" : "text-ink";
  return (
    <div className="px-5 py-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className={`num mt-1 text-[32px] leading-10 font-semibold tracking-tight ${valueTone}`}>
        {value}
      </dd>
      {note ? <p className="mt-0.5 text-[13px] text-faint">{note}</p> : null}
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-start gap-3 px-6 py-10">
      <span className="grid size-10 place-items-center rounded-full bg-sunken text-muted">
        <Icon size={20} strokeWidth={1.75} aria-hidden />
      </span>
      <div>
        <p className="font-medium">{title}</p>
        {children ? <p className="mt-1 max-w-xl text-muted">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

export const buttonClass = {
  primary:
    "inline-flex h-10 items-center justify-center gap-2 rounded-control bg-accent px-4 text-sm font-medium text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-50",
  quiet:
    "inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-medium text-ink transition-colors hover:bg-sunken disabled:opacity-50",
  danger:
    "inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line-strong bg-surface px-4 text-sm font-medium text-bad transition-colors hover:bg-bad-soft disabled:opacity-50",
};

export const inputClass =
  "h-10 w-full rounded-control border border-line-strong bg-surface px-3 text-[15px] text-ink placeholder:text-faint";

export const th = "px-5 py-2.5 text-left text-xs font-medium tracking-wide text-muted uppercase";
export const td = "px-5 py-3 align-middle";
