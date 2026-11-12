import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { getSupabase } from "@/lib/supabase/server";

/** The signed-in person's profile, loaded once per request. Sends strangers to sign in. */
export const getViewer = cache(async () => {
  const supabase = await getSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) redirect("/login");

  const { data: profile } = await supabase
    .from("profiles")
    .select("id, email, full_name, firm_role, is_active")
    .eq("id", userId)
    .maybeSingle();
  if (!profile || !profile.is_active) redirect("/login?reason=inactive");

  return {
    ...profile,
    isAdmin: profile.firm_role === "admin",
    isFirmUser: profile.firm_role !== "external",
  };
});
