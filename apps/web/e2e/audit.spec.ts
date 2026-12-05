import { createClient } from "@supabase/supabase-js";
import { expect, test } from "@playwright/test";
import { PEOPLE, signIn } from "./helpers";

// The Audit page shows the unusual entries the Audit Evidence agent found. The package is built
// by the agent itself (sandbox provider, real ledger) through the worker in the API tests; here a
// package of the same shape is placed as the newest one so the screen can be checked on its own,
// then removed. Needs SUPABASE_URL and SUPABASE_SECRET_KEY.
const admin = () => createClient(process.env.SUPABASE_URL ?? "", process.env.SUPABASE_SECRET_KEY ?? "", { auth: { persistSession: false } });
let indus = "";
let outputId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  const db = admin();
  const { data: client } = await db.from("clients").select("id").eq("name", "Indus Textile Traders").single();
  if (!client) throw new Error("Seed the demo data first.");
  indus = client.id;
  const { data: entry } = await db.from("journal_entries").select("id, entry_date, memo, total_paisa").eq("client_id", indus).eq("status", "posted").limit(1).single();
  if (!entry) throw new Error("No posted entry to point at.");
  const body = {
    entries: [{ entry_id: entry.id, date: entry.entry_date, memo: entry.memo, amount_paisa: entry.total_paisa, document: null, approved_at: null }],
    missing_evidence: [],
    inconsistencies: [],
    anomalies: [
      { entry_id: entry.id, date: entry.entry_date, memo: entry.memo, amount_paisa: entry.total_paisa, rule: "sunday", issue: "Dated on a Sunday: check the date" },
      { entry_id: entry.id, date: entry.entry_date, memo: entry.memo, amount_paisa: entry.total_paisa, rule: "repeat_payment", issue: "Same amount to Shell on 01/10/2026: check it is not paid twice" },
    ],
    activity_log: [],
    coverage: 0,
    disclaimer: "Prepared to support the auditor.",
  };
  const { data, error } = await db
    .from("agent_outputs")
    .insert({ client_id: indus, agent: "audit_evidence", kind: "audit_package", title: "Audit support package (screen check)", body, provider: "sandbox" })
    .select("id")
    .single();
  if (error || !data) throw new Error(`Could not place the package: ${error?.message}`);
  outputId = data.id;
});

test.afterAll(async () => {
  if (outputId) await admin().from("agent_outputs").delete().eq("id", outputId);
});

test("the audit package lists unusual entries with the rule that found each", async ({ page }) => {
  await signIn(page, PEOPLE.reviewer);
  await page.goto(`/audit?client=${indus}`);
  await expect(page.getByRole("heading", { name: "Unusual entries" })).toBeVisible();
  await expect(page.getByText("Found by plain rules, not AI")).toBeVisible();
  await expect(page.getByText("Paid twice?")).toBeVisible();
  await expect(page.getByText("Same amount to Shell on 01/10/2026: check it is not paid twice")).toBeVisible();
});
