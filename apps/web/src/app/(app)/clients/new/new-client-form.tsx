"use client";

import Link from "next/link";
import { useActionState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { servicePlan } from "@/lib/labels";
import { createClient, type NewClientState } from "./actions";

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const initial: NewClientState = { error: null, fields: {} };

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      {children}
      {hint ? <span className="text-[13px] font-normal text-muted">{hint}</span> : null}
    </label>
  );
}

export function NewClientForm() {
  const [state, action, pending] = useActionState(createClient, initial);
  const value = (name: string, fallback = "") => state.fields[name] ?? fallback;

  return (
    <form action={action} className="grid max-w-2xl gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Field label="Client name">
          <input name="name" required defaultValue={value("name")} className={inputClass} />
        </Field>
      </div>
      <Field label="Legal name" hint="As registered with SECP, if different.">
        <input name="legal_name" defaultValue={value("legal_name")} className={inputClass} />
      </Field>
      <Field label="Business" hint="For example: Textile trading, Karachi.">
        <input name="business_type" defaultValue={value("business_type")} className={inputClass} />
      </Field>
      <Field label="NTN">
        <input name="ntn" defaultValue={value("ntn")} className={`${inputClass} num`} />
      </Field>
      <Field label="STRN" hint="Leave empty if not registered for sales tax.">
        <input name="strn" defaultValue={value("strn")} className={`${inputClass} num`} />
      </Field>
      <Field label="Service plan">
        <select name="service_plan" defaultValue={value("service_plan", "bookkeeping")} className={inputClass}>
          {Object.entries(servicePlan).map(([key, label]) => (
            <option key={key} value={key}>
              {label}
            </option>
          ))}
        </select>
      </Field>
      <Field label="Financial year starts">
        <select
          name="fiscal_year_start_month"
          defaultValue={value("fiscal_year_start_month", "7")}
          className={inputClass}
        >
          {MONTHS.map((month, index) => (
            <option key={month} value={index + 1}>
              {month}
            </option>
          ))}
        </select>
      </Field>
      <div className="sm:col-span-2">
        <Field
          label="Always review entries from (Rs)"
          hint="Entries of this amount or more always go to the reviewer. Leave at 0 to review every entry."
        >
          <input
            name="materiality_rupees"
            inputMode="numeric"
            defaultValue={value("materiality_rupees", "0")}
            className={`${inputClass} num max-w-56`}
          />
        </Field>
      </div>

      {state.error ? (
        <p role="alert" className="rounded-control bg-bad-soft px-3 py-2 text-sm text-bad sm:col-span-2">
          {state.error}
        </p>
      ) : null}

      <div className="flex gap-3 sm:col-span-2">
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          {pending ? "Saving…" : "Add client"}
        </button>
        <Link href="/clients" className={buttonClass.quiet}>
          Cancel
        </Link>
      </div>
    </form>
  );
}
