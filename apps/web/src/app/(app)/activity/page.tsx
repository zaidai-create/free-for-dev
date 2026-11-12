import { History } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState, PageHeader, Panel, td, th } from "@/components/ui";
import { formatDateTime } from "@/lib/format";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Activity log" };

const ENTITY: Record<string, string> = {
  clients: "client",
  client_members: "client assignment",
  profiles: "user account",
  reporting_periods: "reporting period",
  approvals: "approval",
};
const VERB: Record<string, string> = { insert: "Added", update: "Changed", delete: "Removed" };

function describe(action: string, detail: unknown): string {
  if (typeof detail !== "object" || detail === null) return "";
  const record = detail as Record<string, unknown>;
  if (action !== "update") {
    const label = record.name ?? record.summary ?? record.full_name ?? record.role;
    return typeof label === "string" ? label : "";
  }
  return Object.entries(record)
    .map(([field, change]) => {
      const to = (change as { to?: unknown } | null)?.to;
      const shown = to === null || typeof to === "object" ? "" : `: ${String(to)}`;
      return `${field.replaceAll("_", " ")}${shown}`;
    })
    .join("; ");
}

export default async function ActivityPage() {
  const supabase = await getSupabase();
  const [logResult, peopleResult] = await Promise.all([
    supabase
      .from("audit_log")
      .select("id, occurred_at, actor_id, actor_kind, action, entity_type, detail, clients(name)")
      .order("occurred_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(100),
    supabase.from("profiles").select("id, full_name"),
  ]);
  if (logResult.error) throw new Error("The activity log could not be loaded.");
  const entries = logResult.data;
  const names = new Map((peopleResult.data ?? []).map((p) => [p.id, p.full_name]));

  return (
    <>
      <PageHeader
        title="Activity log"
        lead="A permanent record of who changed what. Entries cannot be edited or deleted by anyone."
      />
      <Panel>
        {entries.length === 0 ? (
          <EmptyState icon={History} title="No activity you can see yet">
            Partners see the whole firm&apos;s log. Staff see entries for their own clients.
          </EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>When</th>
                  <th className={th}>Who</th>
                  <th className={th}>What</th>
                  <th className={th}>Client</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {entries.map((entry) => {
                  const who =
                    entry.actor_kind === "user"
                      ? ((entry.actor_id && names.get(entry.actor_id)) ?? "Firm staff")
                      : entry.actor_kind === "agent"
                        ? "Agent"
                        : "System";
                  const what = describe(entry.action, entry.detail);
                  return (
                    <tr key={entry.id}>
                      <td className={`${td} num whitespace-nowrap text-muted`}>
                        {formatDateTime(entry.occurred_at)}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{who}</td>
                      <td className={td}>
                        <span className="font-medium">
                          {VERB[entry.action] ?? entry.action} {ENTITY[entry.entity_type] ?? entry.entity_type}
                        </span>
                        {what ? <span className="text-muted"> · {what}</span> : null}
                      </td>
                      <td className={`${td} whitespace-nowrap`}>{entry.clients?.name ?? "–"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      {entries.length === 100 ? (
        <p className="mt-3 text-[13px] text-faint">Showing the latest 100 entries.</p>
      ) : null}
    </>
  );
}
