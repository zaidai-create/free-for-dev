import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

// AI use on Settings: partners see what the agents used; other staff do not. The rows are
// written here the way the agent worker writes them (service role), then removed.
// Needs SUPABASE_URL and SUPABASE_SECRET_KEY.
const stamp = `e2e-${Date.now()}`;
const admin = () => createClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SECRET_KEY ?? "", { auth: { persistSession: false } });

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const { error } = await admin().from("ai_usage").insert([
    { agent: "cfo_intelligence", purpose: "classify_question", provider: "gemini", model: `gemini-3.5-flash-lite-${stamp}`, input_tokens: 1200, output_tokens: 40, ok: true },
    { agent: "document_intelligence", purpose: "extract_document", provider: "gemini", model: `gemini-3.8-flash-${stamp}`, input_tokens: 5400, output_tokens: 900, ok: true },
    { agent: "document_intelligence", purpose: "extract_document", provider: "gemini", model: `gemini-3.8-flash-${stamp}`, input_tokens: 5100, output_tokens: 0, ok: false },
  ]);
  if (error) throw new Error(`Could not add AI use rows: ${error.message}`);
});

test.afterAll(async () => {
  await admin().from("ai_usage").delete().like("model", `%${stamp}`);
});

test("a partner sees the AI use by model and step", async ({ page }) => {
  await signIn(page, PEOPLE.partner);
  await page.goto("/settings");
  const table = page.getByRole("table", { name: "AI use by model and step" });
  const read = table.getByRole("row", { name: new RegExp(`gemini-3.8-flash-${stamp}`) });
  await expect(read).toContainText("Read a document");
  await expect(read).toContainText("10,500");
  await expect(read).toContainText("1 did not work");
  await expect(table.getByRole("row", { name: new RegExp(`gemini-3.5-flash-lite-${stamp}`) })).toContainText("Sort a question");
  await expect(page.getByText(/auto|Automatic|Sandbox/).first()).toBeVisible();
});

test("an accountant does not see the AI use", async ({ page }) => {
  await signIn(page, PEOPLE.accountant);
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI use" })).toHaveCount(0);
});
