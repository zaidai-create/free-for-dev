"use server";

import { createHash, randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { kickAgents } from "@/lib/agent-kick";
import { getSupabase } from "@/lib/supabase/server";

const MAX_BYTES = 20 * 1024 * 1024;
const TYPES: Record<string, string> = {
  "application/pdf": "pdf",
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "text/csv": "csv",
  "text/plain": "txt",
};

export type UploadState = { error: string | null; ok: string | null };

/** Stores the file in the client's private folder and records it; the database then queues
 *  the Document Intelligence agent. Everything runs as the signed-in user. */
export async function uploadDocument(_previous: UploadState, formData: FormData): Promise<UploadState> {
  const client = z.uuid().safeParse(formData.get("client_id"));
  if (!client.success) return { error: "Choose a client.", ok: null };
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload.", ok: null };
  if (file.size > MAX_BYTES) return { error: "Files can be up to 20 MB.", ok: null };
  const mime = file.type === "application/vnd.ms-excel" && file.name.endsWith(".csv") ? "text/csv" : file.type;
  if (!TYPES[mime]) return { error: "Upload a PDF, a photo (JPG, PNG, WebP) or a CSV bank export.", ok: null };
  const isStatement = formData.get("kind") === "bank_statement";

  const bytes = Buffer.from(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(bytes).digest("hex");
  const id = randomUUID();
  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120) || `document.${TYPES[mime]}`;
  const path = `${client.data}/${id}/${safeName}`;

  const supabase = await getSupabase();
  const { data: claims } = await supabase.auth.getClaims();
  const userId = claims?.claims.sub;
  if (!userId) return { error: "Sign in again to upload.", ok: null };

  const existing = await supabase.from("documents").select("id").eq("client_id", client.data).eq("sha256", sha256).maybeSingle();
  if (existing.data) return { error: "This exact file was already uploaded for this client.", ok: null };

  const stored = await supabase.storage.from("client-documents").upload(path, bytes, { contentType: mime, upsert: false });
  if (stored.error) return { error: "The file could not be stored. You may not have access to this client.", ok: null };

  const { error } = await supabase.from("documents").insert({
    id,
    client_id: client.data,
    storage_path: path,
    original_filename: file.name.slice(0, 200),
    mime_type: mime,
    size_bytes: file.size,
    sha256,
    doc_type: isStatement ? "bank_statement" : "unknown",
    uploaded_by: userId,
  });
  if (error?.code === "23505") return { error: "This exact file was already uploaded for this client.", ok: null };
  if (error) return { error: "The document could not be recorded. Try again.", ok: null };

  kickAgents();
  revalidatePath("/documents");
  return { error: null, ok: `${file.name} uploaded. The Document Intelligence agent is reading it.` };
}
