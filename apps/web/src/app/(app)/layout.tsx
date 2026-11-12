import { Sidebar } from "@/components/sidebar";
import { firmRole } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const { count } = await supabase
    .from("approvals")
    .select("id", { count: "exact", head: true })
    .eq("status", "pending");

  return (
    <div className="md:flex">
      <Sidebar
        userName={viewer.full_name || viewer.email}
        userRole={firmRole[viewer.firm_role]}
        pendingApprovals={count ?? 0}
      />
      <main className="min-w-0 flex-1 px-4 py-8 md:px-10 md:py-10">
        <div className="mx-auto max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
