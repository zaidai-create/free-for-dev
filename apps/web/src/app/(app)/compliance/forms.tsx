"use client";

import { Check, Plus, RotateCcw } from "lucide-react";
import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import type { DeadlineRule, DeadlineRuleCode } from "@/lib/pk-deadlines";
import { addDeadline, addStandardDeadlines, type CalendarState, setDeadlineDone } from "./actions";

const initial: CalendarState = { error: null, message: null };

function Result({ state }: { state: CalendarState }) {
  if (state.error) {
    return (
      <p role="alert" className="text-sm text-bad">
        {state.error}
      </p>
    );
  }
  return state.message ? (
    <p role="status" className="text-sm font-medium text-good">
      {state.message}
    </p>
  ) : null;
}

export function DoneControl({ id, title, done }: { id: string; title: string; done: boolean }) {
  const [state, action, pending] = useActionState(setDeadlineDone, initial);
  const [open, setOpen] = useState(false);

  if (done) {
    return (
      <form action={action} className="flex flex-col items-end gap-1">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="done" value="false" />
        <button type="submit" disabled={pending} className={`${buttonClass.quiet} h-9 px-3`} aria-label={`Open again: ${title}`}>
          <RotateCcw size={15} strokeWidth={1.75} aria-hidden />
          Open again
        </button>
        {state.error ? <Result state={state} /> : null}
      </form>
    );
  }
  return (
    <form action={action} className="flex flex-col items-stretch gap-2 sm:items-end">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="done" value="true" />
      {open ? (
        <div className="flex w-full flex-col gap-2 sm:w-72">
          <label className="flex flex-col gap-1 text-sm font-medium">
            Note (optional)
            <input name="note" maxLength={1000} autoFocus className={inputClass} placeholder="e.g. CPR or PSID number" />
          </label>
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={() => setOpen(false)} className={`${buttonClass.quiet} h-9 px-3`}>
              Back
            </button>
            <button type="submit" disabled={pending} className={`${buttonClass.primary} h-9 px-3`}>
              {pending ? "Saving…" : "Confirm done"}
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`${buttonClass.quiet} h-9 px-3`} aria-label={`Mark done: ${title}`}>
          <Check size={15} strokeWidth={1.75} aria-hidden />
          Mark done
        </button>
      )}
      <Result state={state} />
    </form>
  );
}

export function StandardDeadlinesForm({
  clientId,
  rules,
  checked,
}: {
  clientId: string;
  rules: DeadlineRule[];
  checked: DeadlineRuleCode[];
}) {
  const [state, action, pending] = useActionState(addStandardDeadlines, initial);
  return (
    <form action={action} className="flex flex-col gap-4">
      <input type="hidden" name="client_id" value={clientId} />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium">Which deadlines apply to this client</legend>
        {rules.map((r) => (
          <label key={r.code} className="flex min-h-12 items-start gap-3 rounded-xl border border-line px-3 py-2.5 text-sm has-[:checked]:border-accent">
            <input type="checkbox" name="codes" value={r.code} defaultChecked={checked.includes(r.code)} className="mt-1 size-4 accent-accent" />
            <span className="min-w-0">
              <span className="block font-medium">{r.label}</span>
              <span className="block text-muted">{r.when}</span>
              <span className={`block text-xs ${r.fromFbr ? "text-muted" : "text-warn"}`}>{r.source}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <div className="flex flex-wrap items-end gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          For the next
          <select name="months" defaultValue="6" className={`${inputClass} w-36`}>
            <option value="3">3 months</option>
            <option value="6">6 months</option>
            <option value="12">12 months</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={buttonClass.primary}>
          <Plus size={16} strokeWidth={2} aria-hidden />
          {pending ? "Adding…" : "Add to calendar"}
        </button>
      </div>
      <Result state={state} />
    </form>
  );
}

export function AddDeadlineForm({ clientId, today }: { clientId: string; today: string }) {
  const [state, action, pending] = useActionState(addDeadline, initial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="client_id" value={clientId} />
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        What is due
        <input name="title" required maxLength={200} className={inputClass} placeholder="e.g. Reply to FBR notice under s.122" />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Due on
        <input type="date" name="due_date" required defaultValue={today} className={inputClass} />
      </label>
      <label className="flex flex-col gap-1.5 text-sm font-medium">
        Note (optional)
        <input name="note" maxLength={1000} className={inputClass} />
      </label>
      <div>
        <button type="submit" disabled={pending} className={buttonClass.quiet}>
          <Plus size={16} strokeWidth={1.75} aria-hidden />
          {pending ? "Adding…" : "Add deadline"}
        </button>
      </div>
      <Result state={state} />
    </form>
  );
}
