import { Sidebar } from "@/components/sidebar";
import { Topbar } from "@/components/topbar";
import { firmRole } from "@/lib/labels";
import { getViewer } from "@/lib/session";
import { getSupabase } from "@/lib/supabase/server";

const todayLabel = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Karachi",
  weekday: "short",
  month: "short",
  day: "numeric",
  year: "numeric",
});

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const viewer = await getViewer();
  const supabase = await getSupabase();
  const [pendingResult, latestResult, clientsResult] = await Promise.all([
    supabase.from("approvals").select("client_id").eq("status", "pending"),
    supabase
      .from("approvals")
      .select("id, summary, clients(name)")
      .eq("status", "pending")
      .order("created_at", { ascending: false })
      .limit(5),
    supabase.from("clients").select("id, name").order("name"),
  ]);
  const pendingRows = pendingResult.data ?? [];
  const clientsWithWork = new Set(pendingRows.map((r) => r.client_id)).size;
  const name = viewer.full_name || viewer.email;

  return (
    <div className="lg:flex">
      <Sidebar
        userName={name}
        userRole={firmRole[viewer.firm_role]}
        counts={{ approvals: pendingRows.length, clients: clientsWithWork }}
      />
      <main className="min-w-0 flex-1 px-4 py-6 md:px-8 lg:px-10 lg:py-7">
        <div className="mx-auto max-w-[1280px]">
          <Topbar
            userName={name}
            pendingTotal={pendingRows.length}
            pending={(latestResult.data ?? []).map((a) => ({ id: a.id, summary: a.summary, client: a.clients?.name ?? "" }))}
            clients={clientsResult.data ?? []}
            today={todayLabel.format(new Date())}
          />
          {children}
        </div>
      </main>
    </div>
  );
}
