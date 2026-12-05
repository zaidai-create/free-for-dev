import { AlertTriangle, Bot, Check, ChevronLeft, CircleAlert, Download, FileText, Info, KeyRound, Lock, Scale } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, buttonClass } from "@/components/ui";
import { formatDate, formatDateTime, formatPaisa, todayInPakistan } from "@/lib/format";
import { PAPER_KINDS, type PaperKind, proposeFigures } from "@/lib/fbr-papers";
import { IRIS_FORM, RULES, incomeLines, taxpayerMessage, wealthCheck } from "@/lib/pk-tax";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { CopyValue, FiguresForm, ReturnActions, WhatsAppSummary } from "../controls";
import { RETURN_COLUMNS, RETURN_COLUMNS_BEFORE_EVERY_TAXPAYER, asIndividualReturn, isMissingColumn, isSupportedYear, kindLabel, paperFromRow, readCredits, readFound, readHeads, registrationOf, resultFor, stageOf } from "../data";
import { AddPapers, RemovePaper, UseFigures } from "../papers";

export const metadata: Metadata = { title: "Tax return" };

const card = "rounded-[22px] border border-line bg-surface shadow-card";
const rupeesPlain = (paisa: number) => (paisa / 100).toLocaleString("en-PK");

export default async function ReturnPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const full = await supabase.from("tax_returns").select(RETURN_COLUMNS).eq("id", id).is("deleted_at", null).maybeSingle();
  let r = full.data;
  if (isMissingColumn(full.error)) {
    const before = await supabase.from("tax_returns").select(RETURN_COLUMNS_BEFORE_EVERY_TAXPAYER).eq("id", id).is("deleted_at", null).maybeSingle();
    r = before.data ? asIndividualReturn(before.data) : null;
  }
  if (!r) notFound();

  let role: string | null = null;
  if (!viewer.isAdmin) {
    const { data: m } = await supabase.from("client_members").select("role").eq("client_id", r.client_id).eq("user_id", viewer.id).maybeSingle();
    role = m?.role ?? null;
  }
  const isStaff = viewer.isAdmin || role === "accountant" || role === "reviewer";
  const canReview = viewer.isAdmin || role === "reviewer";

  const { data: history } = await supabase
    .from("audit_log")
    .select("id, action, occurred_at, actor_id")
    .eq("entity_type", "tax_returns")
    .eq("entity_id", r.id)
    .like("action", "tax_return_%")
    .order("occurred_at", { ascending: true })
    .limit(50);

  const actorIds = [...new Set((history ?? []).map((h) => h.actor_id).filter((a): a is string => a !== null))];
  const { data: actors } = actorIds.length
    ? await supabase.from("profiles").select("id, full_name").in("id", actorIds)
    : { data: [] as { id: string; full_name: string | null }[] };
  const nameOf = (actor: string | null) => actors?.find((a) => a.id === actor)?.full_name ?? "Someone";

  const { data: paperRows } = await supabase
    .from("tax_return_documents")
    .select("id, kind, file_name, storage_path, status, found, created_at, used_at")
    .eq("return_id", r.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: true });
  const papers = await Promise.all(
    (paperRows ?? []).map(async (p) => {
      const { data: link } = await supabase.storage.from("client-documents").createSignedUrl(p.storage_path, 600);
      return { ...p, url: link?.signedUrl ?? null, read: readFound(p.found) };
    }),
  );

  const result = resultFor(r);
  const { credits, unreadable } = readCredits(r.credits);
  const { heads } = readHeads(r.income_heads);
  const individual = r.taxpayer_kind === "individual";
  const lines = incomeLines({ salary: Number(r.salary_paisa), bankProfit: Number(r.bank_profit_paisa), heads });
  const hasIncome = result !== null && result.totalIncome + Number(r.other_income_paisa) > 0;
  const stage = stageOf(r);
  const confirmed = r.client_confirmed_at !== null;
  const editable = r.status === "draft" && isStaff;
  const rules = isSupportedYear(r.tax_year) ? RULES[r.tax_year] : null;

  const steps = [
    { label: "Figures", done: r.status !== "draft" },
    { label: "CA review", done: r.status === "approved" || r.status === "filed" },
    { label: "Taxpayer OK", done: confirmed },
    { label: "Filed in IRIS", done: r.status === "filed" },
  ];
  const current = steps.findIndex((s) => !s.done);

  const wealth =
    result && r.wealth_opening_paisa !== null && r.wealth_closing_paisa !== null
      ? wealthCheck({
          opening: Number(r.wealth_opening_paisa),
          closing: Number(r.wealth_closing_paisa),
          income: result.totalIncome + Number(r.other_income_paisa),
          tax: result.totalTax,
          expenses: Number(r.personal_expenses_paisa ?? 0),
        })
      : null;

  const message = result
    ? taxpayerMessage({
        name: r.taxpayer_name.split(/\s+/)[0] ?? r.taxpayer_name,
        taxYear: r.tax_year,
        totalTax: formatPaisa(result.totalTax),
        deducted: formatPaisa(result.creditsClaimed),
        balance: result.balance,
        balanceText: formatPaisa(Math.abs(result.balance)),
      })
    : "";

  const proposal =
    r.status === "draft" && isStaff
      ? proposeFigures(
          { salary: Number(r.salary_paisa), bankProfit: Number(r.bank_profit_paisa), wealthOpening: r.wealth_opening_paisa === null ? null : Number(r.wealth_opening_paisa), credits },
          (paperRows ?? []).map(paperFromRow),
        )
      : null;
  const haveKinds = new Set(papers.map((p) => p.kind));
  const checklist: { label: string; hint: string; done: boolean }[] = individual
    ? [
        { label: "CNIC", hint: "Seen once to start the return; only the masked number is kept", done: true },
        { label: "Salary certificate", hint: "From every employer for the year", done: haveKinds.has("salary_certificate") },
        { label: "Bank profit certificates", hint: "Every bank with a savings or deposit account", done: haveKinds.has("bank_profit_certificate") },
        { label: "Tax certificates", hint: "Electricity, phone and internet, vehicle token, property", done: haveKinds.has("withholding_certificate") },
        { label: "Last year's wealth statement", hint: "Or last year's return, for net assets on 1 July", done: haveKinds.has("last_year_wealth_statement") || r.wealth_opening_paisa !== null },
        { label: "Bank statements", hint: "Balances on 30 June for the wealth statement", done: haveKinds.has("bank_statement") },
        { label: "Other income papers", hint: "Rent agreement, dividend and NCCPL capital gain statements, sale deeds, export proceeds (PRC)", done: lines.some((l) => !["salary", "bank_profit"].includes(l.key)) },
        { label: "Assets, loans and household spending", hint: "Ask the taxpayer; type them in the wealth statement below", done: r.wealth_closing_paisa !== null && r.personal_expenses_paisa !== null },
      ]
    : [
        { label: "NTN certificate", hint: r.taxpayer_kind === "company" ? "And the certificate of incorporation" : "And the partnership deed", done: true },
        { label: "Accounts for the year", hint: r.taxpayer_kind === "company" ? "Audited financial statements and the tax computation" : "Profit and loss and balance sheet", done: heads.businessProfit > 0 },
        { label: "Sales tax returns", hint: "Turnover for the year, for minimum tax", done: heads.turnover > 0 },
        { label: "Tax certificates", hint: "Tax deducted by customers (153), on imports (148), rent (155), bank profit (151)", done: haveKinds.has("withholding_certificate") || credits.length > 0 },
        { label: "Bank statements", hint: "For every business account", done: haveKinds.has("bank_statement") },
        { label: "Advance tax challans", hint: "Quarterly payments under section 147", done: credits.some((c) => c.section === "147") },
      ];

  const credit = (section: string) => credits.find((c) => c.section === section);
  const claimed = (section: string) => {
    const c = credit(section);
    return c ? (c.perIris === null ? c.perCertificate : Math.min(c.perCertificate, c.perIris)) : 0;
  };
  const irisValues = result
    ? [
        ...lines.map((l) => ({ label: l.label, value: l.amount })),
        ...credits.map((c) => ({ label: `Tax deducted: ${c.label} (section ${c.section})`, value: claimed(c.section) })),
      ].filter((v) => v.value > 0)
    : [];

  return (
    <>
      <Link href="/returns" className="mb-3 inline-flex h-10 items-center gap-1 text-[15px] text-accent">
        <ChevronLeft size={18} className="rtl:-scale-x-100" aria-hidden /> Tax Returns
      </Link>

      <header className="mb-6 flex flex-wrap items-center gap-4">
        <span className="grid size-14 place-items-center rounded-full bg-accent-soft text-[20px] font-semibold text-accent" aria-hidden>
          {r.taxpayer_name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? "").join("")}
        </span>
        <div className="min-w-0 flex-1">
          <h1 className="text-[28px] break-words leading-9 font-bold tracking-tight md:text-[34px] md:leading-[42px]">{r.taxpayer_name}</h1>
          <p className="num text-[15px] text-muted">{registrationOf(r)}{individual ? "" : ` · ${kindLabel(r.taxpayer_kind)}`} · Tax year {r.tax_year}{r.clients?.name && r.clients.name !== r.taxpayer_name ? ` · ${r.clients.name}` : ""}</p>
        </div>
        <Badge tone={stage.tone}>{stage.label}</Badge>
      </header>

      <ol className="mb-6 grid grid-cols-4 gap-2" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s.label} className="flex flex-col gap-2" aria-current={i === current ? "step" : undefined}>
            <span className={`h-1.5 rounded-full ${s.done ? "bg-good" : i === current ? "bg-accent" : "bg-line"}`} />
            <span className={`flex items-center gap-1 text-[12px] sm:text-[13px] ${s.done ? "text-good" : i === current ? "font-medium text-ink" : "text-faint"}`}>
              {s.done ? <Check size={13} aria-hidden /> : null}{s.label}
            </span>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6 max-lg:contents">
          {result && !hasIncome ? (
            <section className={`${card} px-6 py-5 max-lg:order-first`} aria-label="Result">
              <p className="font-medium">Enter the income below</p>
              <p className="mt-1 text-muted">
                {individual
                  ? "You need the salary certificate, the bank's profit and tax certificate, any other income papers, and the tax deducted that IRIS shows for this person."
                  : "You need the accounts for the year, the turnover from the sales tax returns, and the tax deducted that IRIS shows for this NTN."}{" "}
                The tax is worked out as soon as you save.
              </p>
            </section>
          ) : result ? (
            <section className={`${card} overflow-hidden max-lg:order-first`} aria-label="Result">
              <div className={`px-6 pt-6 pb-5 ${result.balance > 0 ? "bg-sunken" : "bg-good-soft"}`}>
                <p className="text-[15px] text-muted">{result.balance > 0 ? "Tax to pay" : result.balance < 0 ? "Refund due" : "Nothing to pay"}</p>
                <p className={`num mt-1 text-[44px] leading-[52px] font-bold tracking-tight ${result.balance > 0 ? "text-ink" : "text-good"}`}>
                  {formatPaisa(Math.abs(result.balance))}
                </p>
                <p className="mt-1 text-[13px] text-muted">
                  Tax for the year <span className="num font-medium whitespace-nowrap text-ink">{formatPaisa(result.totalTax)}</span> · already deducted <span className="num font-medium whitespace-nowrap text-ink">{formatPaisa(result.creditsClaimed)}</span>
                </p>
              </div>
              <dl className="divide-y divide-line">
                {result.steps.map((s) => (
                  <div key={s.label} className="flex items-baseline justify-between gap-4 px-6 py-3">
                    <dt className="text-[15px]">{s.label}{s.note ? <span className="block text-[12px] text-faint">{s.note}</span> : null}</dt>
                    <dd className="num shrink-0 text-[15px] font-medium whitespace-nowrap">{s.amount < 0 ? `− ${formatPaisa(-s.amount)}` : formatPaisa(s.amount)}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : (
            <section className={`${card} px-6 py-5 max-lg:order-first`}>
              <p className="font-medium">The rules for tax year {r.tax_year} are not in Financey yet.</p>
              <p className="mt-1 text-muted">Financey only works out years whose rates a CA has checked. Prepare this one by hand.</p>
            </section>
          )}

          {result?.needsCa.length ? (
            <Alert tone="bad" icon={CircleAlert} title="A CA must prepare this return">{result.needsCa.map((n) => <p key={n}>{n}</p>)}</Alert>
          ) : null}
          {result?.checks.length ? (
            <Alert tone="info" icon={Info} title="For the reviewer to check">{result.checks.map((n) => <p key={n}>{n}</p>)}</Alert>
          ) : null}
          {result?.mismatches.length ? (
            <Alert tone="warn" icon={AlertTriangle} title="Certificate and FBR's record do not match">
              {result.mismatches.map((m) => (
                <p key={m.section}>
                  {m.label} ({m.section}): certificate <span className="num">{formatPaisa(m.perCertificate)}</span>, IRIS <span className="num">{formatPaisa(m.perIris)}</span>.{" "}
                  {m.difference > 0 ? <>Claiming the IRIS figure. Ask the deductor to file the missing <span className="num">{formatPaisa(m.difference)}</span>, then update it here.</> : <>IRIS shows more than the certificate; get the corrected certificate.</>}
                </p>
              ))}
            </Alert>
          ) : null}
          {result?.unconfirmed.length ? (
            <Alert tone="info" icon={Info} title="Not yet checked against IRIS">
              <p>{result.unconfirmed.map((c) => `${c.label} (${c.section})`).join(", ")}. Enter the figure FBR holds before sending for review.</p>
            </Alert>
          ) : null}
          {unreadable ? <Alert tone="bad" icon={CircleAlert} title="Some deductions could not be read">Open the figures and save them again.</Alert> : null}

          {r.status === "draft" || papers.length > 0 ? (
            <section className={`${card} p-5 sm:p-6`} aria-label="Taxpayer's papers">
              <h2 className="text-[18px] font-semibold tracking-tight">Taxpayer&apos;s papers</h2>
              <p className="mb-4 text-[14px] text-muted">
                {r.status === "draft"
                  ? "Add everything the taxpayer gave you in one go. Financey sorts each paper, reads the amounts it can, and fills the figures when you say so."
                  : "The papers this return was prepared from."}
              </p>
              {r.status === "draft" ? (
                <ul className="mb-5 grid gap-x-6 gap-y-2.5 sm:grid-cols-2" aria-label="What the taxpayer gives">
                  {checklist.map((c) => (
                    <li key={c.label} className="flex gap-2.5 text-[14px]">
                      <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-full ${c.done ? "bg-good text-accent-ink" : "border border-line-strong"}`} aria-hidden>
                        {c.done ? <Check size={12} strokeWidth={3} /> : null}
                      </span>
                      <span>
                        <span className={c.done ? "font-medium" : ""}>{c.label}</span>
                        <span className="sr-only">{c.done ? " (done)" : " (still needed)"}</span>
                        <span className="block text-[12px] text-faint">{c.hint}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {r.status === "draft" ? <AddPapers returnId={r.id} /> : null}

              {papers.length > 0 ? (
                <ul className="mt-5 divide-y divide-line overflow-hidden rounded-[18px] border border-line" aria-label="Papers added">
                  {papers.map((p) => (
                    <li key={p.id} className="flex items-start gap-3 px-4 py-3">
                      <FileText size={18} className="mt-0.5 shrink-0 text-muted" aria-hidden />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          {p.url ? (
                            <a href={p.url} target="_blank" rel="noreferrer" className="truncate font-medium text-accent hover:underline">{p.file_name}</a>
                          ) : <span className="truncate font-medium">{p.file_name}</span>}
                          <Badge tone={p.status === "used" ? "good" : p.status === "read" ? "info" : "warn"}>
                            {p.status === "used" ? "Used" : p.status === "read" ? "Read" : "Type its figures"}
                          </Badge>
                        </div>
                        <p className="text-[12px] text-faint">{PAPER_KINDS[p.kind as PaperKind].title}</p>
                        {p.read.amounts.length > 0 ? (
                          <ul className="mt-1 flex flex-col gap-0.5 text-[13px]">
                            {p.read.amounts.map((a) => (
                              <li key={`${a.field}-${a.label}`} className="flex justify-between gap-3">
                                <span className="min-w-0 truncate text-muted" title={a.label}>&ldquo;{a.label}&rdquo;</span>
                                <span className="num shrink-0 font-medium">{formatPaisa(a.paisa)}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                      {editable ? <RemovePaper id={p.id} returnId={r.id} name={p.file_name} /> : null}
                    </li>
                  ))}
                </ul>
              ) : null}

              {proposal && proposal.changes.length === 0 && papers.some((p) => p.status === "used") ? (
                <p role="status" className="mt-4 flex items-start gap-2 rounded-[14px] bg-good-soft px-3 py-2 text-[13px] text-good">
                  <Check size={15} className="mt-0.5 shrink-0" aria-hidden />
                  <span>Figures filled from the papers{(() => { const last = papers.map((p) => p.used_at).filter((d): d is string => d !== null).sort().at(-1); return last ? ` on ${formatDateTime(last)}` : ""; })()}. Check each against its paper and fill the IRIS column before sending for review.</span>
                </p>
              ) : null}
              {proposal && proposal.changes.length > 0 ? (
                <div className="mt-5 rounded-[18px] bg-accent-soft p-4" role="region" aria-label="Figures found">
                  <p className="mb-2 font-semibold">Financey found {proposal.changes.length} figure{proposal.changes.length === 1 ? "" : "s"} in the papers</p>
                  <ul className="mb-3 flex flex-col gap-1.5 text-[14px]">
                    {proposal.changes.map((c) => (
                      <li key={c.what} className="flex flex-wrap items-baseline justify-between gap-x-3">
                        <span className="min-w-0">{c.what}<span className="block text-[12px] text-faint">from {c.sources.join(", ")}</span></span>
                        <span className="num shrink-0 whitespace-nowrap">
                          {c.from !== null && c.from !== 0 ? <span className="text-faint line-through">{formatPaisa(c.from)}</span> : null}{" "}
                          <span className="font-semibold">{formatPaisa(c.to)}</span>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <UseFigures returnId={r.id} count={proposal.changes.length} />
                  <p className="mt-2 text-[12px] text-muted">Read from the papers by matching their labels. Check each against the paper. The IRIS column is never filled from a paper: check it in IRIS.</p>
                </div>
              ) : null}
            </section>
          ) : null}

          {editable ? (
            <section aria-label="Figures">
              <h2 className="mb-3 text-[18px] font-semibold tracking-tight">Figures</h2>
              <FiguresForm
                id={r.id}
                kind={r.taxpayer_kind}
                heads={heads}
                values={{
                  salary: Number(r.salary_paisa),
                  bankProfit: Number(r.bank_profit_paisa),
                  otherIncome: Number(r.other_income_paisa),
                  wealthOpening: r.wealth_opening_paisa === null ? null : Number(r.wealth_opening_paisa),
                  wealthClosing: r.wealth_closing_paisa === null ? null : Number(r.wealth_closing_paisa),
                  personalExpenses: r.personal_expenses_paisa === null ? null : Number(r.personal_expenses_paisa),
                  notes: r.notes ?? "",
                  credits,
                }}
              />
            </section>
          ) : (
            <section className={`${card} overflow-hidden`} aria-label="Figures">
              <h2 className="flex items-center gap-2 px-6 pt-5 pb-2 text-[18px] font-semibold tracking-tight">
                <Lock size={16} className="text-faint" aria-hidden /> Figures
              </h2>
              <dl className="divide-y divide-line">
                {([
                  ...lines.map((l): [string, number] => [l.label, l.amount]),
                  ["Income with no rule here", Number(r.other_income_paisa)],
                  ...credits.map((c): [string, number] => [`Tax deducted: ${c.label} (${c.section})`, c.perCertificate]),
                ] as [string, number][]).filter(([, value]) => value > 0).map(([label, value]) => (
                  <div key={label} className="flex justify-between gap-4 px-6 py-3">
                    <dt className="text-[15px]">{label}</dt>
                    <dd className="num shrink-0 text-[15px] whitespace-nowrap">{formatPaisa(value)}</dd>
                  </div>
                ))}
              </dl>
              {r.notes ? <p className="border-t border-line px-6 py-3 text-[13px] text-muted">{r.notes}</p> : null}
            </section>
          )}
        </div>

        <aside className="flex flex-col gap-6 max-lg:contents">
          <section className={`${card} p-5 max-lg:-order-1`} aria-label="Next step">
            <h2 className="mb-1 text-[17px] font-semibold">Next step</h2>
            <p className="mb-4 text-[14px] text-muted">
              {r.status === "draft" ? "Enter the figures from the certificates, check them in IRIS, then send for review."
                : r.status === "in_review" ? "A reviewer checks the figures and approves."
                : r.status === "approved" && !confirmed ? (isStaff ? "Send the summary to the taxpayer. When they say OK, record it here." : "Check the figures. If they are right, confirm.")
                : r.status === "approved" ? "File in IRIS from your firm's login, then record FBR's reference."
                : `Filed on ${r.filed_on ? formatDate(r.filed_on) : ""}. IRIS reference ${r.iris_reference ?? ""}.`}
            </p>
            <ReturnActions
              id={r.id}
              status={r.status}
              confirmed={confirmed}
              isStaff={isStaff}
              canReview={canReview}
              isOwnSubmission={r.submitted_by === viewer.id}
              isPartner={viewer.isAdmin}
              today={todayInPakistan()}
            />
            {r.status === "approved" && !confirmed && isStaff && result ? (
              <div className="mt-4 border-t border-line pt-4">
                <p className="mb-2 text-[13px] text-muted">Message for the taxpayer (Roman Urdu, totals only, no CNIC):</p>
                <pre className="mb-3 rounded-[14px] bg-sunken p-3 font-sans text-[13px] whitespace-pre-wrap text-ink">{message}</pre>
                <WhatsAppSummary message={message} />
              </div>
            ) : null}
            {confirmed && r.status !== "draft" ? (
              <p className="mt-4 flex items-start gap-2 border-t border-line pt-4 text-[13px] text-good">
                <Check size={15} className="mt-0.5 shrink-0" aria-hidden />
                Taxpayer confirmed {r.client_confirmed_at ? formatDateTime(r.client_confirmed_at) : ""}{r.client_confirmed_note ? ` · ${r.client_confirmed_note}` : " from their own login"}
              </p>
            ) : null}
          </section>

          {wealth ? (
            <section className={`${card} p-5`} aria-label="Wealth check">
              <h2 className="mb-3 flex items-center gap-2 text-[17px] font-semibold"><Scale size={17} className="text-muted" aria-hidden /> Wealth check</h2>
              <dl className="flex flex-col gap-1.5 text-[14px]">
                <div className="flex justify-between"><dt className="text-muted">Expected on 30 June</dt><dd className="num">{formatPaisa(wealth.expectedClosing)}</dd></div>
                <div className="flex justify-between"><dt className="text-muted">Declared on 30 June</dt><dd className="num">{formatPaisa(Number(r.wealth_closing_paisa))}</dd></div>
                <div className="flex justify-between border-t border-line pt-1.5 font-medium">
                  <dt>Not explained</dt>
                  <dd className={`num ${wealth.difference === 0 ? "text-good" : "text-warn"}`}>{formatPaisa(wealth.difference)}</dd>
                </div>
              </dl>
              <p className="mt-2 text-[12px] text-faint">
                Start + income − tax − personal expenses. IRIS will not accept the wealth statement until its &quot;unreconciled amount&quot; is nil{wealth.difference === 0 ? "; this one balances." : ". Ask about gifts, loans, inheritance or sale of assets."}
              </p>
            </section>
          ) : null}

          {isStaff && result && (r.status === "approved" || r.status === "filed") ? (
            <section className={`${card} p-5`} aria-label="Filing in IRIS">
              <h2 className="mb-1 flex items-center gap-2 text-[17px] font-semibold"><KeyRound size={17} className="text-muted" aria-hidden /> Filing in IRIS</h2>
              {r.status === "approved" && confirmed && result.needsCa.length === 0 ? (
                <div className="mb-5 rounded-[18px] bg-accent-soft p-4" role="region" aria-label="Fill IRIS automatically">
                  <p className="flex items-center gap-2 font-semibold"><Bot size={17} aria-hidden /> Fill IRIS automatically</p>
                  <p className="mt-1 mb-3 text-[13px] text-muted">
                    Claude opens IRIS in your own Chrome, types these figures, checks IRIS&apos;s tax against Financey&apos;s and stops. You sign in, then press Submit and enter your PIN yourself.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <a href={`/returns/${r.id}/iris-plan`} download className={buttonClass.primary}><Download size={16} aria-hidden /> Download fill plan</a>
                    <a href="/iris-filer.zip" download className={buttonClass.quiet}>Get the IRIS Filer skill</a>
                  </div>
                  <ol className="mt-3 list-decimal ps-5 text-[13px] text-muted">
                    <li>Once: add the IRIS Filer skill to Claude and connect Claude in Chrome.</li>
                    <li>In Claude, say &ldquo;fill IRIS with this plan&rdquo; and attach the fill plan.</li>
                    <li>Sign in to IRIS when asked. Check the draft Claude leaves, then submit it yourself.</li>
                  </ol>
                </div>
              ) : null}
              <p className="mb-4 text-[13px] text-muted">{r.status === "approved" && confirmed ? "Or do it by hand: tap a figure to copy it, then paste it in IRIS." : "Tap a figure to copy it, then paste it in IRIS."}</p>
              <ol className="flex flex-col gap-4 text-[14px]">
                <Step n={1}>Sign in to <span className="font-medium">iris.fbr.gov.pk</span> with your firm&apos;s own login. Financey never sees it.</Step>
                <Step n={2}>
                  {individual
                    ? <>Open the return for this taxpayer&apos;s CNIC (from your client file) and pick form 114(1), tax year {r.tax_year}.</>
                    : <>Open the return for NTN <span className="num">{r.ntn}</span> and pick {IRIS_FORM[r.taxpayer_kind]}, tax year {r.tax_year}.</>}
                </Step>
                <Step n={3}>
                  Enter these figures:
                  <ul className="mt-2 flex flex-col gap-2">
                    {irisValues.map((v) => (
                      <li key={v.label} className="flex flex-wrap items-center justify-between gap-2">
                        <span className="min-w-0 flex-1 text-[13px] text-muted">{v.label}</span>
                        <CopyValue value={rupeesPlain(v.value)} label={v.label} />
                      </li>
                    ))}
                  </ul>
                </Step>
                {r.wealth_closing_paisa !== null ? (
                  <Step n={4}>In the wealth statement (116(2)), enter the assets and personal expenses, and check the unreconciled amount is nil.</Step>
                ) : null}
                <Step n={r.wealth_closing_paisa !== null ? 5 : 4}>
                  Compare the tax IRIS works out with Financey&apos;s: <span className="num font-medium">{formatPaisa(result.totalTax)}</span>. If they differ, stop and check before going on.
                </Step>
                {result.balance > 0 ? (
                  <Step n={r.wealth_closing_paisa !== null ? 6 : 5}>
                    Pay <span className="num font-medium">{formatPaisa(result.balance)}</span> first: make a payment slip (PSID) in IRIS, pay it through a bank or banking app, and enter the CPR number in the return.
                  </Step>
                ) : null}
                <Step n={(r.wealth_closing_paisa !== null ? 6 : 5) + (result.balance > 0 ? 1 : 0)}>Press Submit and enter your PIN yourself. Copy the reference IRIS shows into Next step above.</Step>
              </ol>
              {rules ? <p className="mt-4 text-[12px] text-faint">Rates: {rules.source}</p> : null}
            </section>
          ) : null}

          {history && history.length > 0 ? (
            <section className={`${card} p-5`} aria-label="History">
              <h2 className="mb-3 text-[17px] font-semibold">History</h2>
              <ol className="flex flex-col gap-3">
                {history.map((h) => (
                  <li key={h.id} className="flex gap-3 text-[13px]">
                    <span className="mt-1.5 size-2 shrink-0 rounded-full bg-accent" aria-hidden />
                    <span>
                      <span className="font-medium">{HISTORY[h.action] ?? h.action}</span>
                      <span className="block text-faint">{nameOf(h.actor_id)} · {formatDateTime(h.occurred_at)}</span>
                    </span>
                  </li>
                ))}
              </ol>
            </section>
          ) : null}
        </aside>
      </div>
    </>
  );
}

const HISTORY: Record<string, string> = {
  tax_return_in_review: "Sent for review",
  tax_return_draft: "Sent back to draft",
  tax_return_approved: "Approved",
  tax_return_confirmed: "Taxpayer confirmed",
  tax_return_filed: "Marked as filed",
  tax_return_discarded: "Discarded",
  tax_return_filled_from_documents: "Figures filled from the papers",
};

function Step({ n, children }: { n: number; children: React.ReactNode }) {
  return (
    <li className="flex gap-3">
      <span className="num grid size-6 shrink-0 place-items-center rounded-full bg-accent-soft text-[12px] font-semibold text-accent">{n}</span>
      <div className="min-w-0 flex-1">{children}</div>
    </li>
  );
}

function Alert({ tone, icon: Icon, title, children }: { tone: "bad" | "warn" | "info"; icon: typeof Info; title: string; children: React.ReactNode }) {
  const tones = { bad: "bg-bad-soft text-bad", warn: "bg-warn-soft text-warn", info: "bg-info-soft text-info" } as const;
  return (
    <div role={tone === "bad" ? "alert" : undefined} className={`flex gap-3 rounded-[18px] px-5 py-4 ${tones[tone]}`}>
      <Icon size={18} className="mt-0.5 shrink-0" aria-hidden />
      <div className="text-[14px]">
        <p className="font-semibold">{title}</p>
        <div className="mt-1 flex flex-col gap-1 text-ink">{children}</div>
      </div>
    </div>
  );
}
