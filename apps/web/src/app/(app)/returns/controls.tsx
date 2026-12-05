"use client";

import { Check, ClipboardCheck, Copy, MessageCircle, Plus, Send, ShieldCheck, Trash2, Undo2, X } from "lucide-react";
import { type FormEvent, startTransition, useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { CREDIT_SECTIONS, type IncomeHeads, TAXPAYER_KINDS, type TaxpayerKind } from "@/lib/pk-tax";
import { IncomeHeadsFields } from "./income-heads";
import { type ActionState, confirmReturn, createReturn, discardReturn, markFiled, moveReturn, saveFigures } from "./actions";

const initial: ActionState = { error: null };

/**
 * Submits without React's automatic form reset, so a rejected form keeps what the person typed.
 */
function keepValues(dispatch: (data: FormData) => void) {
  return (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    startTransition(() => dispatch(data));
  };
}

function Result({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-[13px] text-bad">{state.error}</p>;
  if (state.done) return <p role="status" className="text-[13px] text-good">{state.done}</p>;
  return null;
}

/** An inset grouped row, as in iOS Settings: the label on the left, the value on the right. */
function Row({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex min-h-14 items-center justify-between gap-4 px-4 py-2">
      <span className="min-w-0">
        <span className="block text-[15px]">{label}</span>
        {hint ? <span className="block text-[12px] text-faint">{hint}</span> : null}
      </span>
      {children}
    </label>
  );
}

const groupClass = "divide-y divide-line overflow-hidden rounded-[18px] border border-line bg-surface";
const moneyInput =
  "num h-10 w-40 rounded-[10px] bg-sunken px-3 text-right text-[15px] text-ink placeholder:text-faint focus:bg-surface focus:outline-2 focus:outline-accent";

const rupees = (paisa: number | null | undefined) => (paisa === null || paisa === undefined ? "" : (paisa / 100).toLocaleString("en-PK"));

function Money({ name, value, placeholder = "0", label }: { name: string; value: number | null | undefined; placeholder?: string; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-[13px] text-faint">Rs</span>
      <input name={name} defaultValue={rupees(value)} inputMode="numeric" autoComplete="off" placeholder={placeholder} aria-label={label} className={moneyInput} />
    </span>
  );
}

export function NewReturnForm({ clients, years }: { clients: { id: string; name: string }[]; years: number[] }) {
  const [state, action, pending] = useActionState(createReturn, initial);
  const [kind, setKind] = useState<TaxpayerKind>("individual");
  return (
    <form onSubmit={keepValues(action)} className="flex max-w-xl flex-col gap-5">
      <div className={groupClass}>
        <Row label="Client" hint="Everyone on this client's team can see the return">
          <select name="client_id" required className={`${inputClass} w-56`} defaultValue={clients[0]?.id}>
            {clients.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Row>
        <Row label="Who is filing">
          <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as TaxpayerKind)} className={`${inputClass} w-56`}>
            {TAXPAYER_KINDS.map((k) => <option key={k.key} value={k.key}>{k.label}</option>)}
          </select>
        </Row>
        <Row label={kind === "individual" ? "Taxpayer's name" : kind === "company" ? "Company's name" : "Firm's name"}>
          <input name="taxpayer_name" required maxLength={120} autoComplete="off" className={`${inputClass} w-56`} placeholder={kind === "individual" ? "Ayesha Khan" : kind === "company" ? "Indus Traders (Pvt) Ltd" : "Khan & Sons"} />
        </Row>
        {kind === "individual" ? (
          <Row label="CNIC" hint="Only 12345-•••••••-1 is kept">
            <input key="cnic" name="cnic" required inputMode="numeric" autoComplete="off" className={`${inputClass} num w-56`} placeholder="35202-1234567-1" />
          </Row>
        ) : (
          <Row label="NTN" hint="As on the FBR registration certificate">
            <input key="ntn" name="ntn" required inputMode="numeric" autoComplete="off" className={`${inputClass} num w-56`} placeholder="1234567-8" />
          </Row>
        )}
        <Row label="Tax year">
          <select name="tax_year" className={`${inputClass} w-56`} defaultValue={years[0]}>
            {years.map((y) => <option key={y} value={y}>{y} (July {y - 1} to June {y})</option>)}
          </select>
        </Row>
      </div>
      <div className="flex items-center gap-3">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          <Plus size={16} aria-hidden /> {pending ? "Starting…" : "Start return"}
        </button>
        <Result state={state} />
      </div>
    </form>
  );
}

type CreditRow = { key: number; section: string; certificate: number | null; iris: number | null };

export function FiguresForm({
  id,
  kind,
  heads,
  values,
}: {
  id: string;
  kind: TaxpayerKind;
  heads: IncomeHeads;
  values: {
    salary: number; bankProfit: number; otherIncome: number;
    wealthOpening: number | null; wealthClosing: number | null; personalExpenses: number | null;
    notes: string; credits: { section: string; perCertificate: number; perIris: number | null }[];
  };
}) {
  const [state, action, pending] = useActionState(saveFigures, initial);
  const [rows, setRows] = useState<CreditRow[]>(() =>
    values.credits.length
      ? values.credits.map((c, i) => ({ key: i, section: c.section, certificate: c.perCertificate, iris: c.perIris }))
      : [{ key: 0, section: kind === "individual" ? "149" : "153", certificate: null, iris: null }],
  );
  const used = new Set(rows.map((r) => r.section));
  const nextFree = CREDIT_SECTIONS.find((s) => !used.has(s.section));

  return (
    <form onSubmit={keepValues(action)} className="flex flex-col gap-6">
      <input type="hidden" name="id" value={id} />

      <fieldset>
        <legend className="mb-2 px-4 text-[13px] font-medium tracking-wide text-muted uppercase">Income for the year</legend>
        <div className={groupClass}>
          {kind === "individual" ? (
            <Row label="Salary" hint="Taxable salary on the employer's certificate"><Money name="salary" value={values.salary} label="Salary in rupees" /></Row>
          ) : <input type="hidden" name="salary" value="" />}
          <Row label="Bank profit" hint={kind === "company" ? "Taxed with the company's income" : "Profit on savings and deposits, 20%"}><Money name="bank_profit" value={values.bankProfit} label="Bank profit in rupees" /></Row>
          <Row label="Income with no rule here" hint="Sends the return to a CA. Leave empty if none"><Money name="other_income" value={values.otherIncome} label="Other income in rupees" /></Row>
        </div>
        <IncomeHeadsFields kind={kind} heads={heads} />
      </fieldset>

      <fieldset>
        <legend className="mb-2 px-4 text-[13px] font-medium tracking-wide text-muted uppercase">Tax already deducted</legend>
        <div className={groupClass}>
          <div className="hidden grid-cols-[1fr_11rem_11rem_2.5rem] gap-3 px-4 py-2 text-[12px] text-faint sm:grid">
            <span>Where it was taken</span><span className="text-right">On the certificate</span><span className="text-right">In IRIS (FBR record)</span><span />
          </div>
          {rows.map((r) => (
            <div key={r.key} className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-[1fr_11rem_11rem_2.5rem] sm:items-center sm:gap-3">
              <select
                name="credit_section"
                aria-label="Where the tax was taken"
                className={`${inputClass} h-10`}
                value={r.section}
                onChange={(e) => setRows((all) => all.map((x) => (x.key === r.key ? { ...x, section: e.target.value } : x)))}
              >
                {CREDIT_SECTIONS.filter((s) => s.section === r.section || !used.has(s.section)).map((s) => (
                  <option key={s.section} value={s.section}>{s.label} ({s.section})</option>
                ))}
              </select>
              <input name="credit_certificate" defaultValue={rupees(r.certificate)} inputMode="numeric" placeholder="Rs 0" aria-label="Tax on the certificate, rupees" className={`${moneyInput} w-full`} />
              <input name="credit_iris" defaultValue={rupees(r.iris)} inputMode="numeric" placeholder="Not checked" aria-label="Tax shown in IRIS, rupees" className={`${moneyInput} w-full`} />
              <button
                type="button"
                aria-label="Remove this line"
                className="grid size-10 place-items-center rounded-full text-faint hover:bg-sunken hover:text-bad"
                onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}
              >
                <X size={16} strokeWidth={1.75} aria-hidden />
              </button>
            </div>
          ))}
          {nextFree ? (
            <button
              type="button"
              className="flex min-h-12 w-full items-center gap-2 px-4 text-[15px] text-accent hover:bg-sunken"
              onClick={() => setRows((all) => [...all, { key: Math.max(0, ...all.map((x) => x.key)) + 1, section: nextFree.section, certificate: null, iris: null }])}
            >
              <Plus size={16} aria-hidden /> Add a deduction
            </button>
          ) : null}
        </div>
        <p className="mt-2 px-4 text-[13px] text-faint">
          In IRIS, open the taxpayer&apos;s record and look at the tax deducted that FBR holds. If it is less than the certificate, Financey claims the lower amount, so the return does not draw a notice.
        </p>
      </fieldset>

      {kind === "individual" ? (
      <fieldset>
        <legend className="mb-2 px-4 text-[13px] font-medium tracking-wide text-muted uppercase">Wealth statement (116(2))</legend>
        <div className={groupClass}>
          <Row label="Net assets on 1 July" hint="Last year's closing figure"><Money name="wealth_opening" value={values.wealthOpening} placeholder="Optional" label="Net assets at the start, rupees" /></Row>
          <Row label="Net assets on 30 June"><Money name="wealth_closing" value={values.wealthClosing} placeholder="Optional" label="Net assets at the end, rupees" /></Row>
          <Row label="Personal expenses" hint="Household, school fees, travel, bills"><Money name="personal_expenses" value={values.personalExpenses} placeholder="Optional" label="Personal expenses, rupees" /></Row>
        </div>
      </fieldset>
      ) : null}

      <fieldset>
        <legend className="mb-2 px-4 text-[13px] font-medium tracking-wide text-muted uppercase">Notes for the reviewer</legend>
        <textarea name="notes" defaultValue={values.notes} maxLength={2000} rows={3} className={`${inputClass} h-auto py-2.5`} placeholder="Where each figure came from" />
      </fieldset>

      <div className="sticky bottom-4 z-10 flex items-center gap-3 self-start rounded-full border border-line bg-glass px-2 py-2 shadow-float backdrop-blur">
        <button type="submit" disabled={pending} className={`${buttonClass.primary} rounded-full`}>
          <Check size={16} aria-hidden /> {pending ? "Saving…" : "Save and work out"}
        </button>
        <span className="pe-3"><Result state={state} /></span>
      </div>
    </form>
  );
}

type Move = { status: "draft" | "in_review" | "approved"; label: string; kind: "primary" | "quiet" | "danger"; icon: typeof Send };

/** The next step for a return, showing only what this person may do. */
export function ReturnActions({
  id,
  status,
  confirmed,
  isStaff,
  canReview,
  isOwnSubmission,
  isPartner,
  today,
}: {
  id: string;
  status: "draft" | "in_review" | "approved" | "filed";
  confirmed: boolean;
  isStaff: boolean;
  canReview: boolean;
  isOwnSubmission: boolean;
  isPartner: boolean;
  today: string;
}) {
  const [moveState, move, moving] = useActionState(moveReturn, initial);
  const [confirmState, confirm, confirming] = useActionState(confirmReturn, initial);
  const [fileState, file, filing] = useActionState(markFiled, initial);
  const [discardState, discard, discarding] = useActionState(discardReturn, initial);
  const [askDiscard, setAskDiscard] = useState(false);

  // A step's form goes away once the step is done, so its result is shown here instead.
  const finished = [fileState, confirmState].find((s) => s.done);
  if (status === "filed") return finished ? <Result state={finished} /> : null;

  const moves: Move[] = !isStaff ? []
    : status === "draft" ? [{ status: "in_review", label: "Send for review", kind: "primary", icon: Send }]
    : status === "in_review" ? [
        { status: "draft", label: "Send back", kind: "quiet", icon: Undo2 },
        ...(canReview && (!isOwnSubmission || isPartner) ? [{ status: "approved" as const, label: "Approve", kind: "primary" as const, icon: ShieldCheck }] : []),
      ]
    : canReview ? [{ status: "draft", label: "Pull back to draft", kind: "quiet", icon: Undo2 }]
    : [];

  return (
    <div className="flex flex-col gap-4">
      {finished && confirmed ? <Result state={finished} /> : null}
      {moves.length ? (
        <form action={move} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={id} />
          <div className="flex flex-wrap gap-2">
            {moves.map((m) => (
              <button key={m.status} type="submit" name="status" value={m.status} disabled={moving} className={buttonClass[m.kind]}>
                <m.icon size={16} aria-hidden /> {m.label}
              </button>
            ))}
          </div>
          {status === "in_review" && canReview && isOwnSubmission && !isPartner ? (
            <p className="text-[13px] text-muted">You sent this for review, so another reviewer or a partner approves it.</p>
          ) : null}
          <Result state={moveState} />
        </form>
      ) : null}

      {status === "approved" && !confirmed ? (
        <form onSubmit={keepValues(confirm)} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={id} />
          {isStaff ? (
            <>
              <label className="text-[13px] text-muted" htmlFor="confirm-note">How did the taxpayer confirm?</label>
              <input id="confirm-note" name="note" required maxLength={500} className={inputClass} placeholder="OK on WhatsApp, 04/12/2026" />
              <button type="submit" disabled={confirming} className={`${buttonClass.quiet} self-start`}>
                <ClipboardCheck size={16} aria-hidden /> Record confirmation
              </button>
            </>
          ) : (
            <button type="submit" disabled={confirming} className={`${buttonClass.primary} self-start`}>
              <Check size={16} aria-hidden /> Yes, these figures are right
            </button>
          )}
          <Result state={confirmState} />
        </form>
      ) : null}

      {status === "approved" && confirmed && isStaff ? (
        <form onSubmit={keepValues(file)} className="flex flex-col gap-2">
          <input type="hidden" name="id" value={id} />
          <p className="text-[13px] text-muted">After you press Submit in IRIS, copy the reference it shows here.</p>
          <div className="flex flex-wrap gap-2">
            <input name="reference" required maxLength={40} autoComplete="off" className={`${inputClass} num w-56`} placeholder="IRIS reference" aria-label="IRIS reference" />
            <input name="filed_on" type="date" required max={today} defaultValue={today} className={`${inputClass} w-44`} aria-label="Date filed" />
            <button type="submit" disabled={filing} className={buttonClass.primary}>
              <Check size={16} aria-hidden /> Mark as filed
            </button>
          </div>
          <Result state={fileState} />
        </form>
      ) : null}

      {status === "draft" && isStaff ? (
        <form action={discard} className="flex flex-wrap items-center gap-2">
          <input type="hidden" name="id" value={id} />
          {askDiscard ? (
            <>
              <span className="text-sm text-muted">Discard this draft?</span>
              <button type="button" className={buttonClass.quiet} onClick={() => setAskDiscard(false)}>Keep it</button>
              <button type="submit" disabled={discarding} className={buttonClass.danger}><Trash2 size={16} aria-hidden /> Discard</button>
            </>
          ) : (
            <button type="button" className="inline-flex h-10 items-center gap-1.5 text-[13px] text-faint hover:text-bad" onClick={() => setAskDiscard(true)}>
              <Trash2 size={14} aria-hidden /> Discard draft
            </button>
          )}
          <Result state={discardState} />
        </form>
      ) : null}
    </div>
  );
}

/** Copies one value for pasting into IRIS, and says so for a moment. */
export function CopyValue({ value, label }: { value: string; label: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      aria-label={`Copy ${label}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          setCopied(false);
        }
      }}
      className="inline-flex h-9 items-center gap-1.5 rounded-full bg-sunken px-3 text-[13px] font-medium text-ink transition-colors hover:bg-accent-soft hover:text-accent"
    >
      {copied ? <Check size={14} aria-hidden /> : <Copy size={14} strokeWidth={1.75} aria-hidden />}
      <span className="num">{copied ? "Copied" : value}</span>
    </button>
  );
}

/** Opens WhatsApp with the summary filled in; the person picks the contact. */
export function WhatsAppSummary({ message }: { message: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex flex-wrap gap-2">
      <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noopener noreferrer" className={buttonClass.quiet}>
        <MessageCircle size={16} aria-hidden /> Send on WhatsApp
      </a>
      <button
        type="button"
        className={buttonClass.quiet}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(message);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          } catch {
            setCopied(false);
          }
        }}
      >
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} {copied ? "Copied" : "Copy message"}
      </button>
    </div>
  );
}
