"use client";

import { Check, ExternalLink, KeyRound, Trash2 } from "lucide-react";
import { type FormEvent, startTransition, useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { type AiState, removeAiKey, saveAiKey } from "./ai-actions";

const initial: AiState = { error: null };

const PROVIDERS = {
  gemini: { label: "Google Gemini (free tier)", model: "gemini-2.5-flash", models: ["gemini-2.5-flash", "gemini-2.5-flash-lite", "gemini-2.5-pro"], keyAt: "https://aistudio.google.com/apikey", note: "Reads PDFs and photos. The free tier has a daily limit." },
  groq: { label: "Groq (free tier)", model: "meta-llama/llama-4-scout-17b-16e-instruct", models: ["meta-llama/llama-4-scout-17b-16e-instruct", "llama-3.3-70b-versatile", "openai/gpt-oss-120b"], keyAt: "https://console.groq.com/keys", note: "Very fast. Reads photos and digital PDFs, not scanned PDFs." },
  openrouter: { label: "OpenRouter", model: "google/gemini-2.5-flash", models: ["google/gemini-2.5-flash", "meta-llama/llama-3.3-70b-instruct:free"], keyAt: "https://openrouter.ai/keys", note: "One key for many models; some are free." },
} as const;
type ProviderKey = keyof typeof PROVIDERS;

function Result({ state }: { state: AiState }) {
  if (state.error) return <p role="alert" className="text-[13px] text-bad">{state.error}</p>;
  if (state.done) return <p role="status" className="text-[13px] text-good">{state.done}</p>;
  return null;
}

export function AiKeyForm({ current }: { current: { provider: string; model: string } | null }) {
  const [state, save, saving] = useActionState(saveAiKey, initial);
  const [removeState, remove, removing] = useActionState(removeAiKey, initial);
  const [provider, setProvider] = useState<ProviderKey>(current && current.provider in PROVIDERS ? (current.provider as ProviderKey) : "gemini");
  const p = PROVIDERS[provider];

  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    startTransition(() => save(data));
  };

  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      <form onSubmit={submit} className="flex flex-col gap-3" aria-label="AI key">
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Provider</span>
          <select name="provider" value={provider} onChange={(e) => setProvider(e.target.value as ProviderKey)} className={`${inputClass} max-w-md`}>
            {(Object.keys(PROVIDERS) as ProviderKey[]).map((k) => <option key={k} value={k}>{PROVIDERS[k].label}</option>)}
          </select>
          <span className="text-[13px] text-faint">{p.note}</span>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">Model</span>
          <input key={provider} name="model" list={`models-${provider}`} defaultValue={current?.provider === provider ? current.model : p.model} autoComplete="off" spellCheck={false} className={`${inputClass} num max-w-md`} />
          <datalist id={`models-${provider}`}>{p.models.map((m) => <option key={m} value={m} />)}</datalist>
        </label>
        <label className="flex flex-col gap-1.5 text-sm">
          <span className="font-medium">API key</span>
          <input name="key" type="password" required autoComplete="off" spellCheck={false} placeholder={current ? "Paste a new key to replace the saved one" : "Paste the key"} className={`${inputClass} max-w-md`} />
          <a href={p.keyAt} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-[13px] text-accent">
            Get a key from {p.label.split(" (")[0]} <ExternalLink size={13} aria-hidden />
          </a>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <button type="submit" disabled={saving} className={buttonClass.primary}>
            {saving ? <KeyRound size={16} aria-hidden /> : <Check size={16} aria-hidden />} {saving ? "Checking the key…" : "Check and save"}
          </button>
          <Result state={state} />
        </div>
      </form>
      {current ? (
        <form action={remove} className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <button type="submit" disabled={removing} className={buttonClass.quiet}>
            <Trash2 size={16} aria-hidden /> {removing ? "Removing…" : "Remove the key"}
          </button>
          <Result state={removeState} />
        </form>
      ) : null}
    </div>
  );
}
