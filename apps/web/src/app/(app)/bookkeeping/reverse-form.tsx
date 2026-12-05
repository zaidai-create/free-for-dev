"use client";

import { Undo2 } from "lucide-react";
import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { reverseEntry, type ReverseState } from "./actions";

const initial: ReverseState = { error: null, done: false };

export function ReverseForm({ entryId, memo }: { entryId: string; memo: string }) {
  const [state, action, pending] = useActionState(reverseEntry, initial);
  const [open, setOpen] = useState(false);

  if (state.done) {
    return (
      <p role="status" className="text-sm font-medium text-good">
        Reversed. The opposite entry is posted with today&apos;s date.
      </p>
    );
  }
  return (
    <form action={action} className="flex w-full flex-col gap-2">
      <input type="hidden" name="entry_id" value={entryId} />
      {open ? (
        <div className="flex w-full flex-col gap-2 sm:max-w-md">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Reason for reversing
            <textarea
              name="reason"
              required
              rows={2}
              autoFocus
              className={`${inputClass} h-auto py-2`}
              placeholder="For example: booked to the wrong client"
            />
          </label>
          <p className="text-xs text-muted">
            The original stays on the books. An equal and opposite entry is posted today, with this reason and the same source document.
          </p>
          <div className="flex gap-2">
            <button type="button" onClick={() => setOpen(false)} className={buttonClass.quiet}>
              Back
            </button>
            <button type="submit" disabled={pending} className={buttonClass.danger}>
              {pending ? "Reversing…" : "Confirm reverse"}
            </button>
          </div>
        </div>
      ) : (
        <div>
          <button type="button" onClick={() => setOpen(true)} className={buttonClass.quiet} aria-label={`Reverse: ${memo}`}>
            <Undo2 size={16} strokeWidth={1.75} aria-hidden />
            Reverse
          </button>
        </div>
      )}
      {state.error ? (
        <p role="alert" className="text-sm text-bad">
          {state.error}
        </p>
      ) : null}
    </form>
  );
}
