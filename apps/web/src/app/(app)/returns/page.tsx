import { ChevronRight, FileCheck2, Plus, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, EmptyState, PageHeader, buttonClass } from "@/components/ui";
import { formatPaisa } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";
import { getViewer } from "@/lib/session";
import { FILTERS, type FilterKey, RETURN_COLUMNS, RETURN_COLUMNS_BEFORE_EVERY_TAXPAYER, asIndividualReturn, isMissingColumn, registrationOf, resultFor, stageOf } from "./data";

export const metadata: Metadata = { title: "Tax Returns" };

function initials(name: string) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("");
}

export default async function ReturnsPage({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const { show } = await searchParams;
  const filter: FilterKey = FILTERS.some((f) => f.key === show) ? (show as FilterKey) : "all";
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const full = await supabase.from("tax_returns").select(RETURN_COLUMNS).is("deleted_at", null).order("updated_at", { ascending: false }).limit(500);
  let { data, error } = full;
  if (isMissingColumn(error)) {
    // The every-taxpayer migration has not been run here yet: read the older columns.
    const before = await supabase.from("tax_returns").select(RETURN_COLUMNS_BEFORE_EVERY_TAXPAYER).is("deleted_at", null).order("updated_at", { ascending: false }).limit(500);
    data = before.data?.map(asIndividualReturn) ?? null;
    error = before.error;
  }
  // PGRST205: the table is not in the database yet (the migration has not been run there).
  if (error?.code === "PGRST205") {
    return (
      <>
        <PageHeader title="Tax Returns" />
        <div className="card">
          <EmptyState icon={FileCheck2} title="Tax Returns needs a database update">
            A partner runs the file supabase/migrations/20261204090000_personal_tax_returns.sql once in the Supabase SQL Editor. Nothing else changes.
          </EmptyState>
        </div>
      </>
    );
  }
  if (error || !data) throw new Error("The returns could not be loaded.");

  const all = data;
  const counts = {
    draft: all.filter((r) => r.status === "draft").length,
    in_review: all.filter((r) => r.status === "in_review").length,
    waiting: all.filter((r) => r.status === "approved" && !r.client_confirmed_at).length,
    ready: all.filter((r) => r.status === "approved" && r.client_confirmed_at).length,
    filed: all.filter((r) => r.status === "filed").length,
  };
  const shown = filter === "all" ? all : all.filter((r) => r.status === filter);

  const tiles = [
    { label: "Preparing", value: counts.draft, href: "?show=draft" },
    { label: "In review", value: counts.in_review, href: "?show=in_review" },
    { label: "Waiting for taxpayer", value: counts.waiting, href: "?show=approved" },
    { label: "Ready to file", value: counts.ready, href: "?show=approved", strong: true },
    { label: "Filed", value: counts.filed, href: "?show=filed" },
  ];

  return (
    <>
      <PageHeader
        title="Tax Returns"
        lead="Salaried people's income tax returns, worked out, checked against FBR's record and ready to enter in IRIS."
        action={viewer.isFirmUser ? (
          <Link href="/returns/new" className={buttonClass.primary}><Plus size={16} aria-hidden /> New return</Link>
        ) : undefined}
      />

      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {tiles.map((t) => (
          <Link key={t.label} href={t.href} className="card px-4 py-3.5 transition-transform hover:-translate-y-0.5">
            <span className="block text-[13px] text-muted">{t.label}</span>
            <span className={`num mt-1 block text-[28px] leading-9 font-semibold tracking-tight ${t.strong && t.value > 0 ? "text-good" : ""}`}>{t.value}</span>
          </Link>
        ))}
      </div>

      <nav aria-label="Show returns" className="mb-4 inline-flex rounded-full bg-sunken p-1">
        {FILTERS.map((f) => (
          <Link
            key={f.key}
            href={f.key === "all" ? "/returns" : `/returns?show=${f.key}`}
            aria-current={filter === f.key ? "page" : undefined}
            className={`rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors sm:px-4 ${filter === f.key ? "bg-surface text-ink shadow-card" : "text-muted hover:text-ink"}`}
          >
            {f.label}
          </Link>
        ))}
      </nav>

      {shown.length === 0 ? (
        <div className="card">
          <EmptyState
            icon={FileCheck2}
            title={filter === "all" ? "No returns yet" : "Nothing here"}
            action={viewer.isFirmUser && filter === "all" ? <Link href="/returns/new" className={buttonClass.primary}><Plus size={16} aria-hidden /> Start the first return</Link> : undefined}
          >
            {filter === "all" ? "Start a return with the taxpayer's name, CNIC and tax year. You need their salary certificate and bank profit certificate." : "No returns at this step."}
          </EmptyState>
        </div>
      ) : (
        <ul className="divide-y divide-line overflow-hidden rounded-[22px] border border-line bg-surface shadow-card">
          {shown.map((r) => {
            const result = resultFor(r);
            const stage = stageOf(r);
            const flagged = result && (result.needsCa.length > 0 || result.mismatches.length > 0);
            return (
              <li key={r.id}>
                <Link href={`/returns/${r.id}`} className="flex items-center gap-4 px-4 py-3.5 transition-colors hover:bg-sunken sm:px-5">
                  <span className="grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-semibold text-accent" aria-hidden>
                    {initials(r.taxpayer_name)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate font-medium">{r.taxpayer_name}</span>
                      {flagged ? <span className="size-2 shrink-0 rounded-full bg-warn" title="Needs attention" aria-label="Needs attention" /> : null}
                    </span>
                    <span className="num block truncate text-[13px] text-muted">
                      {registrationOf(r)} · Tax year {r.tax_year}{r.clients?.name && r.clients.name !== r.taxpayer_name ? ` · ${r.clients.name}` : ""}
                    </span>
                  </span>
                  <span className="hidden text-right sm:block">
                    {result ? (
                      <>
                        <span className={`num block font-semibold ${result.balance > 0 ? "text-ink" : "text-good"}`}>{formatPaisa(Math.abs(result.balance))}</span>
                        <span className="block text-[12px] text-faint">{result.balance > 0 ? "to pay" : result.balance < 0 ? "refund" : "nothing due"}</span>
                      </>
                    ) : <span className="text-[13px] text-faint">Rules not loaded</span>}
                  </span>
                  <Badge tone={stage.tone}>{stage.label}</Badge>
                  <ChevronRight size={18} className="shrink-0 text-faint" aria-hidden />
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      <p className="mt-6 flex items-start gap-2 text-[13px] text-faint">
        <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
        Financey never asks for or keeps IRIS passwords or PINs, and keeps only a masked CNIC. Returns are filed from your firm&apos;s own IRIS login, after a reviewer approves and the taxpayer confirms.
      </p>
    </>
  );
}
