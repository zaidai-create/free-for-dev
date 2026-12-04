"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { getSupabase } from "@/lib/supabase/server";

const schema = z.object({
  email: z.email(),
  password: z.string().min(1),
});

export type SignInState = { error: string | null };

export async function signIn(_previous: SignInState, formData: FormData): Promise<SignInState> {
  const parsed = schema.safeParse({
    email: formData.get("email"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: "Enter your email address and password." };

  const supabase = await getSupabase();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) {
    // Too many tries, or the sign-in service could not be reached: say so, rather than blaming
    // the password. Neither message reveals whether the email has an account.
    if (error.status === 429) return { error: "Too many attempts. Wait a few minutes, then try again." };
    if (!error.status || error.status >= 500) return { error: "Financey cannot reach its database right now. Try again in a minute; if it keeps happening, tell your partner." };
    // One message for every wrong email or password, so the form never reveals which emails have accounts.
    return { error: "That email and password do not match an account." };
  }
  redirect("/today");
}
