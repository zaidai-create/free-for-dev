import { Building2, ChevronRight, Plus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Badge, buttonClass, EmptyState, PageHeader, Panel, td, th } from "@/components/ui";
import { formatPaisa } from "@/lib/format";
import { clientStatus, servicePlan } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Clients" };

export default async function ClientsPage() {
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const { data: clients, error } = await supabase
    .from("clients")
    .select(
      "id, name, business_type, service_plan, status, materiality_threshold_paisa, client_members(role, profiles(full_name))",
    )
    .order("name");
  if (error) throw new Error("The client list could not be loaded.");

  const newClient = viewer.isAdmin ? (
    <Link href="/clients/new" className={buttonClass.primary}>
      <Plus size={16} strokeWidth={2} aria-hidden />
      New client
    </Link>
  ) : null;

  return (
    <>
      <PageHeader
        title="Clients"
        lead="Each client's records, documents and settings are kept apart from every other client's."
        action={newClient}
      />
      <Panel>
        {clients.length === 0 ? (
          <EmptyState icon={Building2} title="No clients yet" action={newClient}>
            {viewer.isAdmin
              ? "Add the first client to start assigning staff and opening reporting periods."
              : "You have not been assigned to a client. A partner can assign you."}
          </EmptyState>
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-line">
                <tr>
                  <th className={th}>Client</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Reviewer</th>
                  <th className={th}>Accountant</th>
                  <th className={`${th} text-right`}>Review from</th>
                  <th className={th}>Status</th>
                  <th className={th}>
                    <span className="sr-only">Open</span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {clients.map((client) => {
                  const people = (role: string) =>
                    client.client_members
                      .filter((m) => m.role === role)
                      .map((m) => m.profiles?.full_name)
                      .filter(Boolean)
                      .join(", ");
                  const reviewer = people("reviewer");
                  const accountant = people("accountant");
                  return (
                    <tr key={client.id} className="hover:bg-sunken/50">
                      <td className={td}>
                        <Link href={`/clients/${client.id}`} className="font-medium hover:underline">
                          {client.name}
                        </Link>
                        <p className="text-[13px] text-muted">{client.business_type}</p>
                      </td>
                      <td className={td}>{servicePlan[client.service_plan]}</td>
                      <td className={td}>
                        {reviewer || <span className="text-warn">None assigned</span>}
                      </td>
                      <td className={td}>{accountant || <span className="text-faint">–</span>}</td>
                      <td className={`${td} num text-right`}>
                        {client.materiality_threshold_paisa === 0
                          ? "Every entry"
                          : formatPaisa(client.materiality_threshold_paisa)}
                      </td>
                      <td className={td}>
                        <Badge tone={clientStatus[client.status].tone}>
                          {clientStatus[client.status].label}
                        </Badge>
                      </td>
                      <td className={`${td} text-right`}>
                        <Link
                          href={`/clients/${client.id}`}
                          aria-label={`Open ${client.name}`}
                          className="inline-grid size-8 place-items-center rounded-control text-muted hover:bg-sunken hover:text-ink"
                        >
                          <ChevronRight size={17} strokeWidth={1.75} aria-hidden />
                        </Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Panel>
      <p className="mt-3 text-[13px] text-faint">
        “Review from” is the amount at which an entry always needs the reviewer, whatever the
        agent&apos;s confidence.
      </p>
    </>
  );
}
