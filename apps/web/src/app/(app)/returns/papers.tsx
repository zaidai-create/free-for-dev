"use client";

import { FileUp, Loader2, Sparkles, Trash2 } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { buttonClass } from "@/components/ui";
import { type PapersState, addPapers, removePaper, fillFromPapers } from "./papers-actions";

const initial: PapersState = { error: null };

function Outcome({ state }: { state: PapersState }) {
  if (!state.error && !state.done) return null;
  return (
    <div role={state.error ? "alert" : "status"} className={`rounded-[14px] px-3 py-2 text-[13px] ${state.error ? "bg-bad-soft text-bad" : "bg-good-soft text-good"}`}>
      {state.error ?? state.done}
      {state.lines?.length ? (
        <ul className="mt-1 list-disc ps-5 text-ink">
          {state.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
      ) : null}
    </div>
  );
}

/** One drop zone for all of the taxpayer's papers. Each file is sorted and read on its own. */
export function AddPapers({ returnId }: { returnId: string }) {
  const [state, action, pending] = useActionState(addPapers, initial);
  const [names, setNames] = useState<string[]>([]);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  return (
    <form action={action} className="flex flex-col gap-3" onSubmit={() => setTimeout(() => setNames([]), 0)}>
      <input type="hidden" name="return_id" value={returnId} />
      <label
        onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (input.current && e.dataTransfer.files.length) {
            input.current.files = e.dataTransfer.files;
            setNames([...e.dataTransfer.files].map((f) => f.name));
          }
        }}
        className={`flex min-h-32 cursor-pointer flex-col items-center justify-center gap-1.5 rounded-[18px] border-2 border-dashed px-5 py-5 text-center transition-colors ${dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-sunken/60 hover:border-accent"}`}
      >
        <FileUp size={26} strokeWidth={1.6} className="text-accent" aria-hidden />
        <span className="font-semibold">{names.length ? `${names.length} file${names.length === 1 ? "" : "s"} chosen` : "Drop all the papers here, or click to choose"}</span>
        <span className="text-[13px] text-muted">{names.length ? names.join(", ") : "PDFs or photos, several at once · up to 20 MB in total"}</span>
        <input
          ref={input}
          name="files"
          type="file"
          multiple
          required
          accept=".pdf,.jpg,.jpeg,.png,.webp,application/pdf,image/*"
          aria-label="Taxpayer's papers"
          className="sr-only"
          onChange={(e) => setNames([...(e.target.files ?? [])].map((f) => f.name))}
        />
      </label>
      <button type="submit" disabled={pending} className={`${buttonClass.primary} self-start`}>
        {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <FileUp size={16} aria-hidden />}
        {pending ? "Reading…" : "Add and read"}
      </button>
      <Outcome state={state} />
    </form>
  );
}

export function UseFigures({ returnId, count }: { returnId: string; count: number }) {
  const [state, action, pending] = useActionState(fillFromPapers, initial);
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="return_id" value={returnId} />
      {state.done ? null : (
        <button type="submit" disabled={pending} className={`${buttonClass.primary} self-start`}>
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <Sparkles size={16} aria-hidden />}
          {pending ? "Filling…" : `Use these ${count} figure${count === 1 ? "" : "s"}`}
        </button>
      )}
      <Outcome state={state} />
    </form>
  );
}

export function RemovePaper({ id, returnId, name }: { id: string; returnId: string; name: string }) {
  const [state, action, pending] = useActionState(removePaper, initial);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="return_id" value={returnId} />
      <button type="submit" disabled={pending} aria-label={`Remove ${name}`} title={state.error ?? "Remove"} className="grid size-9 place-items-center rounded-full text-faint transition-colors hover:bg-bad-soft hover:text-bad">
        {pending ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Trash2 size={15} aria-hidden />}
      </button>
    </form>
  );
}
