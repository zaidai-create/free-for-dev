"use client";

import { Check, X } from "lucide-react";
import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { decideApproval, type DecisionState } from "./actions";

const initial: DecisionState = { error: null };

export function DecisionForm({ approvalId, summary }: { approvalId: string; summary: string }) {
  const [state, action, pending] = useActionState(decideApproval, initial);
  const [rejecting, setRejecting] = useState(false);

  return (
    <form action={action} className="flex flex-col gap-2 sm:items-end">
      <input type="hidden" name="approval_id" value={approvalId} />
      {rejecting ? (
        <div className="flex w-full flex-col gap-2 sm:w-80">
          <label className="flex flex-col gap-1.5 text-sm font-medium">
            Reason for rejecting
            <textarea
              name="note"
              required
              rows={2}
              autoFocus
              className={`${inputClass} h-auto py-2`}
              placeholder="What needs to change?"
            />
          </label>
          <div className="flex gap-2 sm:justify-end">
            <button type="button" onClick={() => setRejecting(false)} className={buttonClass.quiet}>
              Back
            </button>
            <button
              type="submit"
              name="decision"
              value="rejected"
              disabled={pending}
              className={buttonClass.danger}
            >
              Confirm reject
            </button>
          </div>
        </div>
      ) : (
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setRejecting(true)}
            disabled={pending}
            className={buttonClass.danger}
            aria-label={`Reject: ${summary}`}
          >
            <X size={16} strokeWidth={2} aria-hidden />
            Reject
          </button>
          <button
            type="submit"
            name="decision"
            value="approved"
            disabled={pending}
            className={buttonClass.primary}
            aria-label={`Approve: ${summary}`}
          >
            <Check size={16} strokeWidth={2} aria-hidden />
            {pending ? "Saving…" : "Approve"}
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
