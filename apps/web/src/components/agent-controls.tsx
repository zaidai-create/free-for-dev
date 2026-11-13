"use client";

import { Loader2, Play } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useActionState, useEffect } from "react";
import { queueAgent, type QueueState } from "@/app/(app)/_agents/actions";
import { buttonClass, inputClass } from "./ui";

export type ClientOption = { id: string; name: string };

/** Filters a page by client through ?client=. */
export function ClientPicker({ clients, value, all = true }: { clients: ClientOption[]; value: string; all?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm font-medium">
      <span className="sr-only">Show client</span>
      <select
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          if (e.target.value) next.set("client", e.target.value);
          else next.delete("client");
          router.push(`${pathname}?${next.toString()}`);
        }}
        className={`${inputClass} w-64 rounded-full`}
      >
        {all ? <option value="">All clients</option> : null}
        {clients.map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </select>
    </label>
  );
}

const initial: QueueState = { ok: false, error: null };

/** "Run" button for an agent, with an optional month or question. */
export function RunAgent({
  agent,
  clients,
  clientId,
  label,
  withMonth,
  defaultMonth,
  question,
}: {
  agent: string;
  clients: ClientOption[];
  clientId: string;
  label: string;
  withMonth?: boolean;
  defaultMonth?: string;
  question?: boolean;
}) {
  const pathname = usePathname();
  const [state, action, pending] = useActionState(queueAgent, initial);
  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="agent" value={agent} />
      <input type="hidden" name="path" value={pathname} />
      {clientId ? (
        <input type="hidden" name="client_id" value={clientId} />
      ) : (
        <select name="client_id" required aria-label="Client" className={`${inputClass} w-56`} defaultValue="">
          <option value="" disabled>
            Choose a client
          </option>
          {clients.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      )}
      {withMonth ? (
        <input name="month" type="month" aria-label="Month" defaultValue={defaultMonth} className={`${inputClass} w-44`} />
      ) : null}
      {question ? (
        <input
          name="question"
          aria-label="Question"
          placeholder="Ask about profit, overdue customers, cash needs..."
          className={`${inputClass} min-w-64 flex-1`}
          maxLength={500}
        />
      ) : null}
      <button type="submit" disabled={pending} className={buttonClass.primary}>
        {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Play size={15} aria-hidden />}
        {label}
      </button>
      {state.error ? (
        <p role="alert" className="w-full text-sm text-bad">
          {state.error}
        </p>
      ) : state.ok ? (
        <p role="status" className="w-full text-sm text-good">
          Queued. The agent is working on it.
        </p>
      ) : null}
    </form>
  );
}

/** While agents are working, refresh the page every few seconds so results appear by themselves. */
export function AutoRefresh({ active, every = 2500 }: { active: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => router.refresh(), every);
    return () => window.clearInterval(id);
  }, [active, every, router]);
  return active ? (
    <span role="status" className="inline-flex items-center gap-2 rounded-full bg-accent-soft px-3 py-1 text-[13px] font-medium text-accent">
      <Loader2 size={14} className="animate-spin" aria-hidden /> Agents are working
    </span>
  ) : null;
}
