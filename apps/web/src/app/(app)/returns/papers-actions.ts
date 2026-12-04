"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PAPER_KINDS, type PaperKind, proposeFigures, readPaper } from "@/lib/fbr-papers";
import { getSupabase } from "@/lib/supabase/server";
import { paperFromRow, readCredits } from "./data";

export type PapersState = { error: string | null; done?: string; lines?: string[] };

// One upload is one request; Next.js caps a Server Action body at 21 MB (next.config.ts).
const MAX_TOTAL = 20 * 1024 * 1024;
const MAX_FILES = 12;
const MIME: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Text of a PDF, or "" for a scan, a photo or a file that will not open. */
async function textOf(bytes: Uint8Array, mime: string): Promise<string> {
  if (mime !== "application/pdf") return "";
  try {
    const { extractText, getDocumentProxy } = await import("unpdf");
    // pdf.js takes over (detaches) the buffer it is given, so it reads a copy; the original is stored.
    const pdf = await getDocumentProxy(bytes.slice());
    const { text } = await extractText(pdf, { mergePages: true });
    return text.length > 200_000 ? text.slice(0, 200_000) : text;
  } catch {
    return "";
  }
}

/**
 * Adds the taxpayer's papers to a draft return and reads each one. Several files go in at once;
 * nothing on the return changes until someone presses "Use these figures".
 */
export async function addPapers(_previous: PapersState, formData: FormData): Promise<PapersState> {
  const returnId = z.uuid().safeParse(formData.get("return_id"));
  if (!returnId.success) return { error: "That request could not be read. Try again." };
  const files = formData.getAll("files").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return { error: "Choose the papers to add." };
  if (files.length > MAX_FILES) return { error: `Add up to ${MAX_FILES} files at a time.` };
  if (files.reduce((s, f) => s + f.size, 0) > MAX_TOTAL) return { error: "These files come to more than 20 MB. Add them in two goes." };
  const wrong = files.find((f) => !MIME[f.type]);
  if (wrong) return { error: `${wrong.name}: add PDFs or photos (JPG, PNG, WebP).` };

  const supabase = await getSupabase();
  const { data: ret } = await supabase.from("tax_returns").select("id, client_id, status").eq("id", returnId.data).maybeSingle();
  if (!ret) return { error: "This return was not found." };
  if (ret.status !== "draft") return { error: "Papers can only be added while the return is being prepared." };

  const lines: string[] = [];
  let added = 0;
  for (const file of files) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const text = await textOf(bytes, file.type);
    const hasText = text.replace(/\s+/g, "").length >= 20;
    const reading = readPaper(text, file.name);
    const kind: PaperKind = reading.kind;
    const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-100) || `paper.${MIME[file.type]}`;
    const path = `${ret.client_id}/returns/${ret.id}/${randomUUID()}-${safeName}`;

    const stored = await supabase.storage.from("client-documents").upload(path, bytes, { contentType: file.type, upsert: false });
    if (stored.error) {
      lines.push(`${file.name}: could not be stored. You may not have access to this client.`);
      continue;
    }
    const status = hasText && reading.amounts.length > 0 ? "read" : "not_read";
    const { error } = await supabase.from("tax_return_documents").insert({
      return_id: ret.id,
      client_id: ret.client_id,
      kind,
      file_name: file.name.slice(0, 200),
      storage_path: path,
      mime_type: file.type,
      size_bytes: file.size,
      sha256,
      status,
      found: { amounts: reading.amounts, summary: reading.summary },
    });
    if (error?.code === "23505") {
      await supabase.storage.from("client-documents").remove([path]);
      lines.push(`${file.name}: already added.`);
      continue;
    }
    if (error) {
      await supabase.storage.from("client-documents").remove([path]);
      lines.push(`${file.name}: could not be recorded. Try again.`);
      continue;
    }
    added += 1;
    lines.push(
      status === "read"
        ? `${file.name}: ${PAPER_KINDS[kind].title}, ${reading.amounts.length} figure${reading.amounts.length === 1 ? "" : "s"} found.`
        : hasText
          ? `${file.name}: ${PAPER_KINDS[kind].title}, kept. No figures to use from it.`
          : `${file.name}: a scan or photo. Kept; type its figures below.`,
    );
  }
  revalidatePath(`/returns/${ret.id}`);
  return added > 0 ? { error: null, done: `${added} of ${files.length} added.`, lines } : { error: "Nothing was added.", lines };
}

/**
 * Puts the amounts read from the papers on the return in one go, and marks those papers as used.
 * The figures are worked out again here from what is stored, not from what the page showed.
 */
export async function fillFromPapers(_previous: PapersState, formData: FormData): Promise<PapersState> {
  const returnId = z.uuid().safeParse(formData.get("return_id"));
  if (!returnId.success) return { error: "That request could not be read. Try again." };
  const supabase = await getSupabase();
  const { data: ret } = await supabase
    .from("tax_returns")
    .select("id, status, salary_paisa, bank_profit_paisa, wealth_opening_paisa, credits")
    .eq("id", returnId.data)
    .maybeSingle();
  if (!ret) return { error: "This return was not found." };
  if (ret.status !== "draft") return { error: "This return is no longer a draft, so its figures are locked." };
  const { data: rows, error: readError } = await supabase
    .from("tax_return_documents")
    .select("id, file_name, status, found")
    .eq("return_id", ret.id)
    .is("deleted_at", null);
  if (readError) return { error: "The papers could not be read. Try again." };

  const { credits } = readCredits(ret.credits);
  const { figures, changes, usedIds } = proposeFigures(
    { salary: Number(ret.salary_paisa), bankProfit: Number(ret.bank_profit_paisa), wealthOpening: ret.wealth_opening_paisa === null ? null : Number(ret.wealth_opening_paisa), credits },
    rows.map(paperFromRow),
  );
  if (changes.length === 0 && usedIds.length === 0) return { error: null, done: "The figures already match the papers." };

  const { data: saved, error } = await supabase
    .from("tax_returns")
    .update({
      salary_paisa: figures.salary,
      bank_profit_paisa: figures.bankProfit,
      wealth_opening_paisa: figures.wealthOpening,
      credits: figures.credits.map((c) => ({ section: c.section, label: c.label, per_certificate_paisa: c.perCertificate, per_iris_paisa: c.perIris })),
    })
    .eq("id", ret.id)
    .select("id");
  if (error || saved.length === 0) return { error: "Only the firm's team on this client can fill in the figures." };
  if (usedIds.length > 0) {
    const { error: markError } = await supabase.rpc("mark_return_documents_used", { p_return_id: ret.id, p_document_ids: usedIds });
    if (markError) return { error: "The figures were filled, but the papers could not be marked as used. Refresh the page." };
  }
  revalidatePath(`/returns/${ret.id}`);
  revalidatePath("/returns");
  return {
    error: null,
    done: changes.length ? `${changes.length} figure${changes.length === 1 ? "" : "s"} filled from the papers. Check each against the paper, and fill the IRIS column.` : "The papers are marked as used.",
  };
}

export async function removePaper(_previous: PapersState, formData: FormData): Promise<PapersState> {
  const parsed = z.object({ id: z.uuid(), return_id: z.uuid() }).safeParse({ id: formData.get("id"), return_id: formData.get("return_id") });
  if (!parsed.success) return { error: "That request could not be read. Try again." };
  const supabase = await getSupabase();
  const { error } = await supabase.rpc("remove_return_document", { p_document_id: parsed.data.id });
  if (error) return { error: error.code === "42501" ? "Only the firm's team on this client can remove papers." : "Papers can only be removed while the return is being prepared." };
  revalidatePath(`/returns/${parsed.data.return_id}`);
  return { error: null, done: "Removed." };
}
