"use client";

import { CloudUpload, Loader2 } from "lucide-react";
import { useActionState, useRef, useState } from "react";
import { uploadDocument, type UploadState } from "@/app/(app)/documents/actions";
import type { ClientOption } from "./agent-controls";
import { buttonClass, inputClass } from "./ui";

const initial: UploadState = { error: null, ok: null };

export function UploadForm({ clients, defaultClient }: { clients: ClientOption[]; defaultClient: string }) {
  const [state, action, pending] = useActionState(uploadDocument, initial);
  const [name, setName] = useState("");
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  return (
    <form action={action} className="grid gap-4 md:grid-cols-[minmax(0,1fr)_260px]">
      <label
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (input.current && e.dataTransfer.files.length) {
            input.current.files = e.dataTransfer.files;
            setName(e.dataTransfer.files[0]?.name ?? "");
          }
        }}
        className={`flex min-h-36 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-6 text-center transition-colors ${dragging ? "border-accent bg-accent-soft" : "border-line-strong bg-sunken/60 hover:border-accent"}`}
      >
        <CloudUpload size={30} strokeWidth={1.6} className="text-accent" aria-hidden />
        <span className="font-semibold">{name || "Drop a file here, or click to choose"}</span>
        <span className="text-[13px] text-muted">Invoices, bills and receipts as PDF or photo · bank statements as PDF or CSV · up to 20 MB</span>
        <input
          ref={input}
          name="file"
          type="file"
          required
          accept=".pdf,.jpg,.jpeg,.png,.webp,.csv,application/pdf,image/*,text/csv"
          className="sr-only"
          onChange={(e) => setName(e.target.files?.[0]?.name ?? "")}
        />
      </label>
      <div className="flex flex-col gap-3">
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          Client
          <select name="client_id" required defaultValue={defaultClient} className={inputClass}>
            <option value="" disabled>
              Choose a client
            </option>
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-medium">
          What is it?
          <select name="kind" defaultValue="auto" className={inputClass}>
            <option value="auto">Invoice, bill or receipt</option>
            <option value="bank_statement">Bank statement</option>
          </select>
        </label>
        <button type="submit" disabled={pending} className={`${buttonClass.primary} mt-auto`}>
          {pending ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <CloudUpload size={16} aria-hidden />}
          {pending ? "Uploading…" : "Upload and process"}
        </button>
      </div>
      {state.error ? (
        <p role="alert" className="rounded-xl bg-bad-soft px-3 py-2 text-sm text-bad md:col-span-2">
          {state.error}
        </p>
      ) : null}
      {state.ok ? (
        <p role="status" className="rounded-xl bg-good-soft px-3 py-2 text-sm text-good md:col-span-2">
          {state.ok}
        </p>
      ) : null}
    </form>
  );
}
