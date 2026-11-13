"use client";

import { useActionState } from "react";
import { approveRule, type RuleState } from "@/app/(app)/tax/actions";
import { buttonClass, inputClass } from "./ui";

const initial: RuleState = { error: null };

export function RuleForm({ ruleId }: { ruleId: string }) {
  const [state, action, pending] = useActionState(approveRule, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="rule_id" value={ruleId} />
      <label className="flex flex-col gap-1 text-xs font-medium">
        Rate %
        <input name="rate" required inputMode="decimal" className={`${inputClass} num h-10 w-24`} />
      </label>
      <label className="flex min-w-48 flex-1 flex-col gap-1 text-xs font-medium">
        Source (SRO, notification, section)
        <input name="source" required className={`${inputClass} h-10`} />
      </label>
      <button type="submit" disabled={pending} className={`${buttonClass.primary} h-10`}>
        Approve rule
      </button>
      {state.error ? (
        <p role="alert" className="w-full text-sm text-bad">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
