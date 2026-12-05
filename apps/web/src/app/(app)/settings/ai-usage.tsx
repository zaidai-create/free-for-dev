import { Gauge } from "lucide-react";
import { EmptyState, Panel, td, th } from "@/components/ui";
import { AI_STEPS } from "@/lib/ai-models";
import { formatDate, formatDateTime, todayInPakistan } from "@/lib/format";
import { AGENTS, providerLabel } from "@/lib/labels";
import { getSupabase } from "@/lib/supabase/server";

const DAYS = 30;
const count = new Intl.NumberFormat("en-PK");

/** The last 30 days of AI calls the agents made, for partners. */
export async function AiUsage() {
  const to = todayInPakistan();
  const from = new Date(Date.parse(`${to}T00:00:00Z`) - (DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const supabase = await getSupabase();
  const { data, error } = await supabase.rpc("ai_usage_summary", { p_from: from, p_to: to });
  // PGRST202: the usage table and its summary are not in this database yet.
  if (error?.code === "PGRST202") {
    return (
      <Panel className="p-5 text-sm">
        Recording AI use needs a database update first. A partner runs it once (README: database updates).
      </Panel>
    );
  }
  if (error) throw new Error("AI use could not be loaded.");
  const rows = data.map((r) => ({ ...r, calls: Number(r.calls), failed: Number(r.failed), input_tokens: Number(r.input_tokens), output_tokens: Number(r.output_tokens) }));
  if (rows.length === 0) {
    return (
      <Panel>
        <EmptyState icon={Gauge} title={`No AI calls from ${formatDate(from)} to ${formatDate(to)}`}>
          In Sandbox the agents use fixed rules, so nothing is counted here.
        </EmptyState>
      </Panel>
    );
  }
  const total = (key: "calls" | "failed" | "input_tokens" | "output_tokens") => rows.reduce((s, r) => s + r[key], 0);
  const figures: [string, number, boolean][] = [
    ["Calls", total("calls"), false],
    ["Did not work", total("failed"), total("failed") > 0],
    ["Tokens sent", total("input_tokens"), false],
    ["Tokens back", total("output_tokens"), false],
  ];

  return (
    <Panel>
      <p className="border-b border-line px-5 py-3 text-[13px] text-muted">
        {formatDate(from)} to {formatDate(to)}, as each provider reported it. A call that did not work still counts against a free limit.
      </p>
      <dl className="grid grid-cols-2 gap-3 border-b border-line p-5 sm:grid-cols-4">
        {figures.map(([label, value, bad]) => (
          <div key={label} className="rounded-2xl bg-sunken px-4 py-3">
            <dt className="text-[13px] text-muted">{label}</dt>
            <dd className={`num text-[22px] font-bold ${bad ? "text-warn" : ""}`}>{count.format(value)}</dd>
          </div>
        ))}
      </dl>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm" aria-label="AI use by model and step">
          <thead className="border-b border-line">
            <tr>
              <th className={th}>Model</th>
              <th className={th}>Step</th>
              <th className={`${th} hidden md:table-cell`}>Agent</th>
              <th className={`${th} text-right`}>Calls</th>
              <th className={`${th} text-right`}>Tokens sent</th>
              <th className={`${th} text-right`}>Tokens back</th>
              <th className={`${th} hidden md:table-cell`}>Last</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map((r) => (
              <tr key={`${r.provider}-${r.model}-${r.agent}-${r.purpose}`}>
                <td className={td}>
                  <span className="text-muted">{providerLabel(r.provider)}</span> <span className="num">{r.model}</span>
                </td>
                <td className={td}>{AI_STEPS[r.purpose] ?? r.purpose}</td>
                <td className={`${td} hidden md:table-cell`}>{AGENTS.find((a) => a.kind === r.agent)?.name ?? r.agent}</td>
                <td className={`${td} num whitespace-nowrap text-right`}>
                  {count.format(r.calls)}
                  {r.failed ? <span className="block text-xs text-warn">{count.format(r.failed)} did not work</span> : null}
                </td>
                <td className={`${td} num text-right`}>{count.format(r.input_tokens)}</td>
                <td className={`${td} num text-right`}>{count.format(r.output_tokens)}</td>
                <td className={`${td} num hidden whitespace-nowrap text-muted md:table-cell`}>{formatDateTime(r.last_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
