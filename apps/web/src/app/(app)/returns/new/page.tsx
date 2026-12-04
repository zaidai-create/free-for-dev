import { ChevronLeft, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { EmptyState, PageHeader } from "@/components/ui";
import { visibleClients } from "@/lib/agent-data";
import { TAX_YEARS } from "@/lib/pk-tax";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";
import { NewReturnForm } from "../controls";

export const metadata: Metadata = { title: "New tax return" };

export default async function NewReturnPage() {
  const viewer = await getViewer();
  const clients = await visibleClients();
  // Only clients this person works on: a client user cannot start returns.
  let allowed = clients;
  if (!viewer.isAdmin) {
    const supabase = await getSupabase();
    const { data } = await supabase.from("client_members").select("client_id, role").eq("user_id", viewer.id);
    const staffOn = new Set((data ?? []).filter((m) => m.role !== "client_viewer").map((m) => m.client_id));
    allowed = clients.filter((c) => staffOn.has(c.id));
  }

  return (
    <>
      <Link href="/returns" className="mb-3 inline-flex h-10 items-center gap-1 text-[15px] text-accent">
        <ChevronLeft size={18} className="rtl:-scale-x-100" aria-hidden /> Tax Returns
      </Link>
      <PageHeader title="New return" lead="Start with who it is for. You add the figures on the next screen." />
      {allowed.length === 0 ? (
        <div className="card">
          <EmptyState icon={Users} title="No clients you can prepare returns for">
            Ask a partner to add you to the client&apos;s team. For a person&apos;s own return, add the person as a client first, so only they and your team can see it.
          </EmptyState>
        </div>
      ) : (
        <>
          <NewReturnForm clients={allowed} years={[...TAX_YEARS].sort((a, b) => b - a)} />
          <p className="mt-5 max-w-xl text-[13px] text-faint">
            Tip: add each person as their own client. Everyone with access to a client sees its returns, so a director&apos;s return filed under the company would be visible to the company&apos;s users.
          </p>
        </>
      )}
    </>
  );
}
