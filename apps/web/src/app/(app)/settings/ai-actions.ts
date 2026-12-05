"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { AI_PROVIDERS, AUTO_MODEL } from "@/lib/ai-models";
import { getSupabase } from "@/lib/supabase/server";

export type AiState = { error: string | null; done?: string };

// PGRST202: the functions are not in this database yet (the migration has not been run there).
const NEEDS_UPDATE = "The database needs an update first: a partner runs supabase/migrations/20261206100000_ai_settings.sql once in the Supabase SQL Editor.";

const schema = z.object({
  provider: z.enum(["gemini", "groq", "openrouter"]),
  model: z.string().trim().regex(/^[A-Za-z0-9._:/-]{2,100}$/, "Write auto, or the model name exactly, like gemini-3.8-flash."),
  key: z.string().trim().regex(/^[A-Za-z0-9._-]{20,200}$/, "Paste the whole API key."),
});

const NAMES = { gemini: "Gemini", groq: "Groq", openrouter: "OpenRouter" } as const;

/**
 * Asks the provider whether the key works and the model exists (for auto, both the main and the
 * light model), before it is saved. The key goes only to the provider's own host, in a header.
 */
async function checkKey(provider: keyof typeof NAMES, model: string, key: string): Promise<string | null> {
  const name = NAMES[provider];
  let response: Response;
  try {
    response =
      provider === "gemini"
        ? await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000", { headers: { "x-goog-api-key": key }, signal: AbortSignal.timeout(15_000) })
        : provider === "groq"
          ? await fetch("https://api.groq.com/openai/v1/models", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) })
          : await fetch("https://openrouter.ai/api/v1/key", { headers: { Authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15_000) });
  } catch {
    return `${name} could not be reached to check the key. Try again in a minute.`;
  }
  if (response.status === 400 || response.status === 401 || response.status === 403) return `${name} did not accept this key. Copy it again from ${name}'s site.`;
  if (!response.ok) return `${name} could not check the key just now (${response.status}). Try again in a minute.`;
  if (provider === "openrouter") return null;

  const body: unknown = await response.json().catch(() => null);
  const models = z
    .object({ models: z.array(z.object({ name: z.string() })).optional(), data: z.array(z.object({ id: z.string() })).optional() })
    .safeParse(body);
  if (!models.success) return null;
  const ids = [...(models.data.models ?? []).map((m) => m.name.replace(/^models\//, "")), ...(models.data.data ?? []).map((m) => m.id)];
  const wanted = model === AUTO_MODEL ? [AI_PROVIDERS[provider].main, AI_PROVIDERS[provider].light] : [model];
  const missing = wanted.find((m) => !ids.includes(m));
  if (ids.length > 0 && missing) {
    const close = ids.filter((id) => id.includes(provider === "gemini" ? "flash" : "gpt")).slice(0, 6);
    return `This key cannot use "${missing}". Write one of these as the model: ${close.join(", ") || ids.slice(0, 6).join(", ")}.`;
  }
  return null;
}

export async function saveAiKey(_previous: AiState, formData: FormData): Promise<AiState> {
  const parsed = schema.safeParse({ provider: formData.get("provider"), model: formData.get("model"), key: formData.get("key") });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form." };
  const { provider, model, key } = parsed.data;

  const problem = await checkKey(provider, model, key);
  if (problem) return { error: problem };

  const supabase = await getSupabase();
  const { error } = await supabase.rpc("set_ai_settings", { p_provider: provider, p_model: model, p_key: key });
  if (error?.code === "42501") return { error: "Only a partner can set the AI key." };
  if (error?.code === "PGRST202") return { error: NEEDS_UPDATE };
  if (error) return { error: "The key was not saved. Try again." };
  revalidatePath("/settings");
  revalidatePath("/agents");
  const which = model === AUTO_MODEL ? `${AI_PROVIDERS[provider].main} and ${AI_PROVIDERS[provider].light}` : model;
  return { error: null, done: `Saved. The agents use ${NAMES[provider]} (${which}) from the next task.` };
}

export async function removeAiKey(): Promise<AiState> {
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("clear_ai_settings");
  if (error?.code === "42501") return { error: "Only a partner can remove the AI key." };
  if (error?.code === "PGRST202") return { error: NEEDS_UPDATE };
  if (error) return { error: "The key was not removed. Try again." };
  revalidatePath("/settings");
  revalidatePath("/agents");
  return { error: null, done: "Removed. The agents are back on Sandbox." };
}
