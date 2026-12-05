"use client";

import { ChevronDown, Plus, X } from "lucide-react";
import { useState } from "react";
import { inputClass } from "@/components/ui";
import type { CapitalGain, IncomeHeads, TaxpayerKind } from "@/lib/pk-tax";

const moneyInput =
  "num h-10 w-40 rounded-[10px] bg-sunken px-3 text-right text-[15px] text-ink placeholder:text-faint focus:bg-surface focus:outline-2 focus:outline-accent";
const rupees = (paisa: number) => (paisa ? (paisa / 100).toLocaleString("en-PK") : "");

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

type MoneyKey = { [K in keyof IncomeHeads]: IncomeHeads[K] extends number ? K : never }[keyof IncomeHeads];

function Money({ heads, k, label }: { heads: IncomeHeads; k: MoneyKey; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      <span className="text-[13px] text-faint">Rs</span>
      <input name={`h_${k}`} defaultValue={rupees(heads[k])} inputMode="numeric" autoComplete="off" placeholder="0" aria-label={`${label} in rupees`} className={moneyInput} />
    </span>
  );
}

/** A section that starts closed unless it already holds a figure, so a simple return stays short. */
function Section({ title, hint, open, children }: { title: string; hint: string; open: boolean; children: React.ReactNode }) {
  return (
    <details open={open} className="group rounded-[18px] border border-line bg-surface [&_summary::-webkit-details-marker]:hidden">
      <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 px-4 py-2">
        <span className="min-w-0">
          <span className="block text-[15px] font-medium">{title}</span>
          <span className="block text-[12px] text-faint">{hint}</span>
        </span>
        <ChevronDown size={18} className="shrink-0 text-faint transition-transform duration-200 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="divide-y divide-line border-t border-line">{children}</div>
    </details>
  );
}

type GainRow = CapitalGain & { key: number };

function CapitalGains({ initial }: { initial: CapitalGain[] }) {
  const [rows, setRows] = useState<GainRow[]>(() => initial.map((g, i) => ({ ...g, key: i })));
  const add = () => setRows((all) => [...all, { key: Math.max(0, ...all.map((r) => r.key)) + 1, asset: "securities", acquiredOn: "", disposedOn: "", gain: 0 }]);
  return (
    <div className="px-4 py-3">
      {rows.length === 0 ? <p className="mb-2 text-[13px] text-faint">Shares sold (NCCPL statement), or a plot, house or flat sold this year.</p> : null}
      <ul className="flex flex-col gap-3" aria-label="Capital gains">
        {rows.map((r, i) => (
          <li key={r.key} className="grid grid-cols-2 gap-2 sm:grid-cols-[minmax(7rem,1fr)_9.5rem_9.5rem_9rem_2.5rem] sm:items-center">
            <select name="cg_asset" defaultValue={r.asset} aria-label={`Capital gain ${i + 1}: what was sold`} className={`${inputClass} col-span-2 h-10 sm:col-span-1`}>
              <option value="securities">Shares</option>
              <option value="open_plot">Open plot</option>
              <option value="constructed">House or building</option>
              <option value="flat">Flat</option>
            </select>
            <input type="date" name="cg_acquired" defaultValue={r.acquiredOn} aria-label={`Capital gain ${i + 1}: date bought`} className={`${inputClass} num h-10`} />
            <input type="date" name="cg_disposed" defaultValue={r.disposedOn} aria-label={`Capital gain ${i + 1}: date sold`} className={`${inputClass} num h-10`} />
            <input name="cg_gain" defaultValue={rupees(r.gain)} inputMode="numeric" placeholder="Gain, Rs" aria-label={`Capital gain ${i + 1}: gain in rupees`} className={`${moneyInput} w-full`} />
            <button type="button" aria-label={`Remove capital gain ${i + 1}`} className="grid size-10 place-items-center rounded-full text-faint hover:bg-sunken hover:text-bad" onClick={() => setRows((all) => all.filter((x) => x.key !== r.key))}>
              <X size={16} strokeWidth={1.75} aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      {rows.length < 20 ? (
        <button type="button" onClick={add} className="mt-2 flex min-h-12 items-center gap-2 text-[15px] text-accent">
          <Plus size={16} aria-hidden /> Add a sale
        </button>
      ) : null}
      <p className="mt-1 text-[12px] text-faint">The rate follows the dates: 15% for anything bought from 1 July 2024; older holdings by how long they were held.</p>
    </div>
  );
}

/** Every income head beyond salary and bank profit, grouped the way the IRIS return form groups them. */
export function IncomeHeadsFields({ kind, heads }: { kind: TaxpayerKind; heads: IncomeHeads }) {
  const any = (...keys: MoneyKey[]) => keys.some((k) => heads[k] > 0);
  const company = kind === "company";
  return (
    <div className="mt-3 flex flex-col gap-3">
      <Section title={company ? "Business" : "Business or profession"} hint="Profit after allowed expenses, and turnover for minimum tax" open={company || any("businessProfit", "turnover")}>
        <Row label="Taxable profit" hint="From the accounts, after inadmissible expenses are added back"><Money heads={heads} k="businessProfit" label="Taxable business profit" /></Row>
        <Row label="Turnover" hint={company ? "Sales for the year" : "Minimum tax applies from Rs 10 crore"}><Money heads={heads} k="turnover" label="Turnover" /></Row>
        <Row label="Minimum tax rate" hint="Section 113; 1.25% for most businesses">
          <select name="h_minimumTaxPercent" defaultValue={String(heads.minimumTaxPercent)} className={`${inputClass} h-10 w-40`}>
            <option value="1.25">1.25%</option>
            <option value="0.75">0.75% (poultry, PIA, gas cos.)</option>
            <option value="0.5">0.5% (refineries, OMCs)</option>
            <option value="0.25">0.25% (distributors, rice, flour)</option>
          </select>
        </Row>
        {company ? (
          <Row label="Kind of company" hint="Small company: as defined in section 2(59A)">
            <select name="h_companyKind" defaultValue={heads.companyKind} className={`${inputClass} h-10 w-40`}>
              <option value="other">Company (29%)</option>
              <option value="small">Small company (20%)</option>
              <option value="banking">Banking company (39%)</option>
            </select>
          </Row>
        ) : null}
        {kind === "aop" ? (
          <label className="flex min-h-14 items-center gap-3 px-4 py-2">
            <input type="checkbox" name="h_professionalFirm" defaultChecked={heads.professionalFirm} className="size-5 accent-accent" />
            <span className="text-[15px]">A professional firm that may not incorporate (top rate 40%)</span>
          </label>
        ) : null}
      </Section>

      <Section title="Rent" hint="Rent from a house, shop or plot" open={any("rentGross", "rentExpenses")}>
        <Row label="Rent received" hint="For the whole year"><Money heads={heads} k="rentGross" label="Rent received" /></Row>
        <Row label="Expenses on the property" hint="Allowed under section 15A"><Money heads={heads} k="rentExpenses" label="Expenses on the property" /></Row>
      </Section>

      {kind === "individual" ? (
        <Section title="Pension and other income" hint="Pension, and income from other sources" open={any("pension", "otherSources")}>
          <Row label="Pension from former employer" hint="Tax-free up to Rs 1 crore"><Money heads={heads} k="pension" label="Pension" /></Row>
          <Row label="Other sources" hint="Taxed with other income at normal rates"><Money heads={heads} k="otherSources" label="Other sources" /></Row>
        </Section>
      ) : (
        <Section title="Other income" hint="Income from other sources" open={any("otherSources")}>
          <Row label="Other sources"><Money heads={heads} k="otherSources" label="Other sources" /></Row>
        </Section>
      )}

      <Section title="Savings and shares" hint="Dividends and other profit on debt" open={any("dividendStandard", "dividendNoTaxCompany", "dividendIpp", "otherProfitOnDebt")}>
        <Row label="Dividends" hint="Most companies and REITs, 15%"><Money heads={heads} k="dividendStandard" label="Dividends" /></Row>
        <Row label="Dividends at 25%" hint="From a company that paid no tax, or debt funds"><Money heads={heads} k="dividendNoTaxCompany" label="Dividends at 25%" /></Row>
        <Row label="Dividends from IPPs" hint="Power producers, 7.5%"><Money heads={heads} k="dividendIpp" label="Dividends from IPPs" /></Row>
        {company ? null : <Row label="Other profit on debt" hint="National Savings and other non-bank profit, 15%"><Money heads={heads} k="otherProfitOnDebt" label="Other profit on debt" /></Row>}
      </Section>

      <Section title="Capital gains" hint="Shares, plots, houses and flats sold" open={heads.capitalGains.length > 0}>
        <CapitalGains initial={heads.capitalGains} />
        <label className="flex min-h-14 items-center gap-3 px-4 py-2">
          <input type="checkbox" name="h_notOnAtl" defaultChecked={!heads.onActiveTaxpayersList} className="size-5 accent-accent" />
          <span className="text-[15px]">Not on the Active Taxpayers&apos; List when buying or selling</span>
        </label>
      </Section>

      <Section title="Exports and abroad" hint="Freelancing, IT exports and foreign income" open={any("exportItPseb", "exportServices", "foreignIncome", "foreignTaxPaid")}>
        <Row label="IT exports, PSEB registered" hint="Software, IT and IT-enabled services, 0.25%"><Money heads={heads} k="exportItPseb" label="IT exports" /></Row>
        <Row label="Services exported" hint="Freelancing and other services, 1%"><Money heads={heads} k="exportServices" label="Services exported" /></Row>
        <Row label="Foreign income" hint="Income earned abroad by a resident"><Money heads={heads} k="foreignIncome" label="Foreign income" /></Row>
        <Row label="Tax paid abroad" hint="Credit under section 103"><Money heads={heads} k="foreignTaxPaid" label="Tax paid abroad" /></Row>
      </Section>

      <Section title="Zakat, donations and pension fund" hint="These lower the tax" open={any("zakat", "donations", "pensionFund")}>
        <Row label="Zakat paid" hint="Deducted at source or paid to an approved body"><Money heads={heads} k="zakat" label="Zakat paid" /></Row>
        <Row label="Donations" hint={`To approved bodies; up to ${company ? 20 : 30}% of income counts`}><Money heads={heads} k="donations" label="Donations" /></Row>
        {kind === "individual" ? <Row label="Pension fund" hint="Approved pension fund; up to 20% of income"><Money heads={heads} k="pensionFund" label="Pension fund" /></Row> : null}
      </Section>
    </div>
  );
}
