import "server-only";
import { getSupabase } from "@/lib/supabase/server";
import type { Tone } from "@/lib/labels";

export async function visibleClients() {
  const supabase = await getSupabase();
  const { data } = await supabase.from("clients").select("id, name, status").neq("status", "archived").order("name");
  return data ?? [];
}

/** The client chosen in ?client=, if the viewer can see it. */
export function pickClient(
  clients: { id: string; name: string; status?: string }[],
  wanted: string | undefined,
  fallbackFirst = false,
) {
  const found = clients.find((c) => c.id === wanted);
  if (found) return found.id;
  if (!fallbackFirst) return "";
  // With nothing chosen, open on a client that has books to show.
  return (clients.find((c) => c.status === "active") ?? clients[0])?.id ?? "";
}

export const taskStatus: Record<string, { label: string; tone: Tone }> = {
  queued: { label: "Queued", tone: "neutral" },
  running: { label: "Running", tone: "info" },
  awaiting_review: { label: "Awaiting review", tone: "warn" },
  succeeded: { label: "Done", tone: "good" },
  failed: { label: "Failed", tone: "bad" },
  cancelled: { label: "Cancelled", tone: "neutral" },
};

export const documentStatus: Record<string, { label: string; tone: Tone }> = {
  uploaded: { label: "Uploaded", tone: "neutral" },
  processing: { label: "Reading", tone: "info" },
  extracted: { label: "Read", tone: "info" },
  needs_review: { label: "Needs review", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  rejected: { label: "Rejected", tone: "bad" },
  failed: { label: "Failed", tone: "bad" },
};

export const journalStatus: Record<string, { label: string; tone: Tone }> = {
  draft: { label: "Awaiting approval", tone: "warn" },
  posted: { label: "Posted", tone: "good" },
  rejected: { label: "Rejected", tone: "bad" },
  reversed: { label: "Reversed", tone: "neutral" },
};

export function currentMonth(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Karachi" }).format(new Date()).slice(0, 7);
}

export function previousMonth(): string {
  const [y, m] = currentMonth().split("-").map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
}
