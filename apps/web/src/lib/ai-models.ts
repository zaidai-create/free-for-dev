// The AI models the agents can use. Kept in step with apps/api/app/agents/http_providers.py;
// checked on 05/12/2026 against Google's model and pricing pages, Groq's models and
// deprecations pages, and OpenRouter's model list.

/** Saved instead of a model name: the main model for documents, accounts and reports, the light one for quick steps. */
export const AUTO_MODEL = "auto";

export const AI_PROVIDERS = {
  gemini: {
    label: "Google Gemini (free tier)",
    main: "gemini-3.8-flash",
    light: "gemini-3.5-flash-lite",
    models: ["gemini-3.8-flash", "gemini-3.5-flash-lite", "gemini-4-hydrogen"],
    keyAt: "https://aistudio.google.com/apikey",
    note: "Reads PDFs and photos. The free tier has a daily limit for each model.",
  },
  groq: {
    label: "Groq (free tier)",
    main: "openai/gpt-oss-120b",
    light: "openai/gpt-oss-20b",
    models: ["openai/gpt-oss-120b", "openai/gpt-oss-20b"],
    keyAt: "https://console.groq.com/keys",
    note: "Very fast. Its models read text only: digital PDFs and CSV files, not photos or scans.",
  },
  openrouter: {
    label: "OpenRouter",
    main: "google/gemini-3.8-flash",
    light: "google/gemini-3.5-flash-lite",
    models: ["google/gemini-3.8-flash", "google/gemini-3.5-flash-lite", "google/gemma-4-31b-it:free"],
    keyAt: "https://openrouter.ai/keys",
    note: "One key for many models; some are free.",
  },
} as const;
export type AiProviderKey = keyof typeof AI_PROVIDERS;

/** Models the providers have shut down or stopped offering, and what the agents use instead. */
export const RETIRED_MODELS: Record<string, string> = {
  "gemini-2.5-flash": "gemini-3.8-flash",
  "meta-llama/llama-4-scout-17b-16e-instruct": "openai/gpt-oss-120b",
  "llama-3.1-8b-instant": "openai/gpt-oss-20b",
  "google/gemini-2.5-flash": "google/gemini-3.8-flash",
  "meta-llama/llama-3.3-70b-instruct:free": "google/gemma-4-31b-it:free",
};

/** What a saved model setting means, in words. */
export function describeModel(provider: string, model: string): string {
  const p = AI_PROVIDERS[provider as AiProviderKey];
  if (model === AUTO_MODEL) return p ? `Automatic: ${p.main}, and ${p.light} for quick steps` : "Automatic";
  const replacement = RETIRED_MODELS[model];
  return replacement ? `${model}, retired by the provider, so the agents use ${replacement}` : model;
}

/** Plain names for the steps the agents ask an AI to do. */
export const AI_STEPS: Record<string, string> = {
  extract_document: "Read a document",
  extract_statement: "Read a bank statement",
  choose_account: "Choose an account",
  classify_question: "Sort a question",
  write_narrative: "Write a report or answer",
  draft_reminder: "Draft a reminder",
};
