"use client";

import { Check, ExternalLink, KeyRound, Trash2 } from "lucide-react";
import { type FormEvent, startTransition, useActionState, useState } from "react";
import { buttonClass, inputClass } from "@/components/ui";
import { AI_PROVIDERS as PROVIDERS, AUTO_MODEL, type AiProviderKey as ProviderKey, RETIRED_MODELS } from "@/lib/ai-models";
import { type AiState, removeAiKey, saveAiKey } from "./ai-actions";

const initial: AiState = { error: null };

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
          <input
            key={provider}
            name="model"
            list={`models-${provider}`}
            defaultValue={current?.provider === provider ? (RETIRED_MODELS[current.model] ?? current.model) : AUTO_MODEL}
            autoComplete="off"
            spellCheck={false}
            aria-describedby="model-help"
            className={`${inputClass} num max-w-md`}
          />
          <datalist id={`models-${provider}`}>{[AUTO_MODEL, ...p.models].map((m) => <option key={m} value={m} />)}</datalist>
          <span id="model-help" className="text-[13px] text-faint">
            <span className="num">auto</span> uses <span className="num">{p.main}</span> to read documents, choose accounts and write reports, and the lighter <span className="num">{p.light}</span> to sort questions and draft reminders, which spreads the work over two free limits. Write a model name to use one model for everything.
          </span>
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
