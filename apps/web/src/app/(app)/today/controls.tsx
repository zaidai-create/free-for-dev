"use client";

import { Check, CheckCheck, Lock, RotateCcw, Send, Undo2 } from "lucide-react";
import { useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { type ActionState, approveLowRisk, setPeriodStatus } from "./actions";

const initial: ActionState = { error: null };

function Result({ state }: { state: ActionState }) {
  if (state.error) return <p role="alert" className="text-[13px] text-bad">{state.error}</p>;
  if (state.done) return <p role="status" className="text-[13px] text-good">{state.done}</p>;
  return null;
}

/** Approve every low-risk item in one go, after a second click to confirm. */
export function BulkApprove({ ids }: { ids: string[] }) {
  const [state, action, pending] = useActionState(approveLowRisk, initial);
  const [confirming, setConfirming] = useState(false);
  // After approving, the list is empty but the result should still be shown.
  if (ids.length === 0 && !state.done && !state.error) return null;
  return (
    <form action={action} className="flex flex-col items-start gap-2 sm:items-end">
      {ids.map((id) => <input key={id} type="hidden" name="id" value={id} />)}
      {ids.length === 0 ? null : confirming ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-muted">Approve all {ids.length} low-risk items?</span>
          <button type="button" className={buttonClass.quiet} onClick={() => setConfirming(false)}>Cancel</button>
          <button type="submit" disabled={pending} className={buttonClass.primary}>
            <Check size={16} aria-hidden /> {pending ? "Approving…" : "Yes, approve"}
          </button>
        </div>
      ) : (
        <button type="button" className={buttonClass.quiet} onClick={() => setConfirming(true)} disabled={pending}>
          <CheckCheck size={16} aria-hidden /> Approve {ids.length} low-risk
        </button>
      )}
      <Result state={state} />
    </form>
  );
}

type Move = { status: "open" | "in_review" | "closed"; label: string; kind: "primary" | "quiet" };

/** The next step for one client's month, with only the moves this person is allowed to make. */
export function MonthStep({
  periodId,
  status,
  canReview,
  isPartner,
  blocked,
}: {
  periodId: string;
  status: "open" | "in_review" | "closed";
  canReview: boolean;
  isPartner: boolean;
  blocked: boolean;
}) {
  const [state, action, pending] = useActionState(setPeriodStatus, initial);
  const [reopening, setReopening] = useState(false);

  const moves: Move[] =
    status === "open" ? [{ status: "in_review", label: "Send for review", kind: "primary" }]
    : status === "in_review" ? [
        { status: "open", label: "Send back", kind: "quiet" },
        ...(canReview ? [{ status: "closed" as const, label: "Close month", kind: "primary" as const }] : []),
      ]
    : [];

  return (
    <form action={action} className="flex flex-col items-start gap-2 sm:items-end">
      <input type="hidden" name="period_id" value={periodId} />
      {status === "closed" ? (
        isPartner ? (
          reopening ? (
            <div className="flex w-full flex-col gap-2 sm:w-72">
              <input name="note" required autoFocus className={inputClass} placeholder="Why reopen? (required)" aria-label="Reason for reopening" />
              <div className="flex gap-2 sm:justify-end">
                <button type="button" className={buttonClass.quiet} onClick={() => setReopening(false)}>Cancel</button>
                <button type="submit" name="status" value="open" disabled={pending} className={buttonClass.danger}>
                  <RotateCcw size={16} aria-hidden /> Reopen
                </button>
              </div>
            </div>
          ) : (
            <button type="button" className={buttonClass.quiet} onClick={() => setReopening(true)}>
              <RotateCcw size={16} aria-hidden /> Reopen
            </button>
          )
        ) : (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted"><Lock size={14} aria-hidden /> Closed</span>
        )
      ) : (
        <div className="flex flex-wrap gap-2">
          {moves.map((m) => (
            <button
              key={m.status}
              type="submit"
              name="status"
              value={m.status}
              disabled={pending || (m.status === "closed" && blocked)}
              title={m.status === "closed" && blocked ? "Clear the items listed first" : undefined}
              className={m.kind === "primary" ? buttonClass.primary : buttonClass.quiet}
            >
              {m.status === "in_review" ? <Send size={16} aria-hidden /> : m.status === "closed" ? <Lock size={16} aria-hidden /> : <Undo2 size={16} aria-hidden />}
              {m.label}
            </button>
          ))}
        </div>
      )}
      <Result state={state} />
    </form>
  );
}
