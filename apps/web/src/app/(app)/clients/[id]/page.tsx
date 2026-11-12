import { CalendarDays, Users } from "lucide-react";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";
import { Badge, EmptyState, PageHeader, Panel, Section, td, th } from "@/components/ui";
import { formatDate, formatPaisa, formatPeriod } from "@/lib/format";
import { accountType, clientStatus, memberRole, periodStatus, servicePlan } from "@/lib/labels";
import type { Database } from "@/lib/supabase/database.types";
import { getSupabase } from "@/lib/supabase/server";

type Props = { params: Promise<{ id: string }> };
type AccountType = Database["public"]["Enums"]["account_type"];

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];
const TYPE_ORDER: AccountType[] = ["asset", "liability", "equity", "income", "expense"];

export const metadata: Metadata = { title: "Client" };

export default async function ClientPage({ params }: Props) {
  const { id } = await params;
  // A malformed id can never match a client; answer "not found" without asking the database.
  if (!z.uuid().safeParse(id).success) notFound();

  const supabase = await getSupabase();
  const [clientResult, membersResult, periodsResult, accountsResult] = await Promise.all([
    supabase.from("clients").select("*").eq("id", id).maybeSingle(),
    supabase
      .from("client_members")
      .select("role, user_id, profiles(full_name, email)")
      .eq("client_id", id)
      .order("role"),
    supabase
      .from("reporting_periods")
      .select("id, period_start, period_end, status, closed_at")
      .eq("client_id", id)
      .order("period_start", { ascending: false })
      .limit(12),
    supabase
      .from("accounts")
      .select("id, code, name, type, is_group, is_active")
      .eq("client_id", id)
      .order("code"),
  ]);

  const client = clientResult.data;
  // Row level security hides other clients, so "not yours" and "does not exist" look the same.
  if (!client) notFound();
  const members = membersResult.data ?? [];
  const periods = periodsResult.data ?? [];
  const accounts = accountsResult.data ?? [];

  const facts: [string, React.ReactNode][] = [
    ["Legal name", client.legal_name ?? "–"],
    ["Business", client.business_type ?? "–"],
    ["NTN", <span key="ntn" className="num">{client.ntn ?? "–"}</span>],
    ["STRN", <span key="strn" className="num">{client.strn ?? "Not registered"}</span>],
    ["Service plan", servicePlan[client.service_plan]],
    ["Financial year starts", MONTHS[client.fiscal_year_start_month - 1]],
    ["Currency", client.base_currency],
    [
      "Always review entries from",
      client.materiality_threshold_paisa === 0
        ? "Every entry"
        : formatPaisa(client.materiality_threshold_paisa),
    ],
    ["Ledger", client.ledger_backend === "erpnext" ? "ERPNext (not connected yet)" : "Not set"],
    ["Client since", formatDate(client.created_at)],
  ];

  return (
    <>
      <PageHeader
        title={client.name}
        lead={client.business_type ?? undefined}
        action={
          <Badge tone={clientStatus[client.status].tone}>{clientStatus[client.status].label}</Badge>
        }
      />

      <div className="grid grid-cols-1 gap-x-8 lg:grid-cols-2 [&>*]:min-w-0">
        <Section title="Accounting settings">
          <Panel>
            <dl className="divide-y divide-line">
              {facts.map(([label, value]) => (
                <div key={label} className="flex justify-between gap-6 px-5 py-2.5 text-sm">
                  <dt className="text-muted">{label}</dt>
                  <dd className="text-right font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
        </Section>

        <div>
          <Section title="Team">
            <Panel>
              {members.length === 0 ? (
                <EmptyState icon={Users} title="Nobody is assigned yet">
                  A partner assigns the accountant and the reviewer. Until a reviewer is assigned,
                  only partners can approve this client&apos;s entries.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {members.map((member) => (
                    <li key={member.user_id} className="flex items-center justify-between gap-4 px-5 py-3">
                      <div className="min-w-0">
                        <p className="truncate font-medium">
                          {member.profiles?.full_name ?? "Firm staff"}
                        </p>
                        <p className="truncate text-[13px] text-muted">{member.profiles?.email}</p>
                      </div>
                      <Badge tone={member.role === "reviewer" ? "info" : "neutral"}>
                        {memberRole[member.role]}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </Section>

          <Section title="Reporting periods">
            <Panel>
              {periods.length === 0 ? (
                <EmptyState icon={CalendarDays} title="No periods opened yet">
                  Monthly periods are opened by the client&apos;s accountant.
                </EmptyState>
              ) : (
                <ul className="divide-y divide-line">
                  {periods.map((period) => (
                    <li key={period.id} className="flex items-center justify-between gap-4 px-5 py-3 text-sm">
                      <span className="font-medium">{formatPeriod(period.period_start)}</span>
                      <span className="flex items-center gap-3">
                        {period.closed_at ? (
                          <span className="num text-[13px] text-muted">
                            closed {formatDate(period.closed_at)}
                          </span>
                        ) : null}
                        <Badge tone={periodStatus[period.status].tone}>
                          {periodStatus[period.status].label}
                        </Badge>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Panel>
          </Section>
        </div>
      </div>

      <Section title="Chart of accounts" aside={`${accounts.filter((a) => !a.is_group).length} accounts`}>
        <Panel>
          {accounts.length === 0 ? (
            <p className="px-5 py-4 text-muted">No accounts have been set up for this client.</p>
          ) : (
            <table className="w-full text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={`${th} w-28`}>Code</th>
                  <th className={th}>Account</th>
                  <th className={th}>Type</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {TYPE_ORDER.flatMap((type) =>
                  accounts
                    .filter((account) => account.type === type)
                    .map((account) => (
                      <tr key={account.id} className={account.is_group ? "bg-sunken/60" : undefined}>
                        <td className={`${td} num font-mono text-[13px] text-muted`}>{account.code}</td>
                        <td className={`${td} ${account.is_group ? "font-semibold" : "pl-9"}`}>
                          {account.name}
                        </td>
                        <td className={`${td} text-muted`}>
                          {account.is_group ? "" : accountType[account.type]}
                        </td>
                      </tr>
                    )),
                )}
              </tbody>
            </table>
          )}
        </Panel>
      </Section>
    </>
  );
}
